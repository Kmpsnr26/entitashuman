import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createSkillExecutor } from '../nara-core/execution/index.js';
import { createDecisionEngine } from '../nara-core/decision/index.js';
import { createNaraToolRegistry } from './nara-tool-registry.mjs';

const bounded = (value, fallback, min, max) => Number.isFinite(Number(value)) && value != null
  ? Math.max(min, Math.min(max, Math.floor(Number(value)))) : fallback;

function withAbort(promise, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    const abort = () => finish(new Error('Pekerjaan dibatalkan.'));
    const timer = setTimeout(() => finish(new Error('Waktu respons model terlampaui.')), timeoutMs);
    let settled = false;
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      error ? reject(error) : resolve(value);
    }
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(value => finish(null, value), error => finish(error));
  });
}

export function createNaraConversationRuntime({ workspaceRoot, desktopTools = [], provider, nara,
  modelStore, plugins = [], skills = [], mcpClients = [], mcpServers = [] } = {}) {
  const jobs = new Map();
  const executor = createSkillExecutor({ bus: nara?.bus, limits: { maxTimeoutMs: 180000, maxOutputBytes: 4 * 1024 * 1024 } });
  const decisions = createDecisionEngine({ bus: nara?.bus });
  const root = () => path.resolve(typeof workspaceRoot === 'function' ? workspaceRoot() : workspaceRoot || process.cwd());
  const generations = new Set();
  const makeGeneration = servers => {
    const generation = { registry: createNaraToolRegistry({ workspaceRoot: root, desktopTools, plugins, skills, mcpClients, mcpServers: servers }), refs: 0, retired: false };
    generations.add(generation);
    return generation;
  };
  function dispose(generation) {
    generation.registry.close({ closeInjected: false });
    generations.delete(generation);
  }
  let current = makeGeneration(mcpServers), initialization, closed = false;
  let reloadTail = Promise.resolve();
  function initialize() {
    if (closed) return Promise.reject(new Error('Runtime NARA sudah ditutup.'));
    if (!initialization) initialization = (async () => {
      const state = modelStore?.list ? await modelStore.list() : null;
      if (closed) throw new Error('Runtime NARA sudah ditutup.');
      if (Array.isArray(state?.mcpServers) && state.mcpServers.length) {
        dispose(current);
        current = makeGeneration(state.mcpServers);
      }
      await current.registry.initialize();
    })();
    return initialization;
  }
  function reloadMcp(servers) {
    const operation = reloadTail.then(async () => {
      await initialize();
      if (servers === undefined) servers = modelStore?.list ? (await modelStore.list()).mcpServers : [];
      if (!Array.isArray(servers)) throw new Error('Daftar server MCP tidak valid.');
      const next = makeGeneration(servers);
      try {
        await next.registry.initialize();
        if (closed) throw new Error('Runtime NARA sudah ditutup.');
      } catch (error) { dispose(next); throw error; }
      const old = current;
      current = next;
      old.retired = true;
      if (!old.refs) dispose(old);
      return current.registry.inventory();
    });
    reloadTail = operation.catch(() => {});
    return operation;
  }

  function snapshot(id) {
    const j = jobs.get(id);
    if (!j) throw new Error('Tugas NARA tidak ditemukan.');
    const { resolve, ...pending } = j.pending || {};
    return { id, state: j.state, pending: j.pending ? pending : null, events: [...j.events], result: j.result, error: j.error, modelUsed: j.modelUsed };
  }
  function ask(j, name, args) {
    if (j.controller.signal.aborted) return Promise.resolve(false);
    j.state = 'waiting';
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(false), 300000);
      function finish(allowed) {
        clearTimeout(timer);
        j.pending = null;
        if (!j.controller.signal.aborted) j.state = 'running';
        resolve(allowed);
      }
      j.pending = { id: randomUUID(), name, args, resolve: finish };
    });
  }
  async function selection({ selectedProvider, modelId, agentId, followDefaults = true }) {
    const data = modelStore?.list ? await modelStore.list() : null;
    const agents = data?.agents || [], models = data?.models || [];
    const canonical = id => id === 'openai-api' ? 'openai' : id;
    const matches = model => !selectedProvider || !model || canonical(selectedProvider) === canonical(model.provider);
    let agent = agentId ? agents.find(a => a.id === agentId)
      : followDefaults && !modelId ? agents.find(a => a.id === data?.defaults?.agentId) : null;
    if (agentId && !agent) throw new Error('Agent NARA tidak ditemukan.');
    if (agent && !agentId && !modelId) {
      const candidate = models.find(m => m.id === (agent.modelId || (followDefaults ? data?.defaults?.modelId : '')));
      if (!matches(candidate)) agent = null;
    }
    const defaultModel = models.find(m => m.id === data?.defaults?.modelId);
    const explicitSelection = Boolean(modelId || agentId);
    const selectedModelId = modelId || agent?.modelId || (followDefaults && matches(defaultModel) ? data?.defaults?.modelId : null);
    const model = selectedModelId ? models.find(m => m.id === selectedModelId) : null;
    if (selectedModelId && !model) throw new Error('Model NARA tidak ditemukan.');
    if (!explicitSelection && !matches(model)) {
      throw new Error('Provider tidak sesuai dengan model yang dipilih.');
    }
    return { agent, model, provider: model?.provider || selectedProvider };
  }
  function complete(j, label) {
    if (!j.workStarted || j.workCompleted) return;
    j.workCompleted = true;
    try { nara?.completeWork({ id: j.id, label }); } catch {}
  }
  async function run(j, text, history, options) {
    const registered = [];
    let generation;
    const signal = j.controller.signal;
    const workspace = root();
    try {
      const selected = await selection(options);
      if (signal.aborted) return;
      await initialize();
      if (signal.aborted) return;
      generation = current;
      generation.refs++;
      const tools = selected.model?.capabilities?.tools === false ? [] : generation.registry.list(selected.agent);
      for (const t of tools) {
        const id = t.name + ':' + j.id;
        executor.register({ id, timeoutMs: 150000, handler: (args, context) => t.run(args, {
          ...context, signal: AbortSignal.any([signal, context.signal]), jobId: j.id, workspace
        }) });
        registered.push({ ...t, skillId: id });
      }
      nara?.startWork({ id: j.id, label: text.slice(0, 100) });
      j.workStarted = true;
      const instruction = 'Anda NARA Core. Gunakan alat yang tersedia untuk pekerjaan nyata. Laporkan hasil dengan jujur.'
        + (selected.agent?.instruction ? '\nInstruksi agent: ' + selected.agent.instruction : '');
      const messages = [{ role: 'system', content: instruction }, ...history, { role: 'user', content: text }];
      const maxCalls = bounded(selected.agent?.limits?.maxCalls || selected.model?.limits?.maxCalls || undefined, 12, 1, 32);
      const timeoutMs = bounded(selected.agent?.limits?.timeoutMs || selected.model?.limits?.timeoutMs || undefined, 90000, 1000, 300000);
      let toolCalls = 0;
      for (let step = 0; step < maxCalls; step++) {
        if (signal.aborted) return;
        const response = await withAbort(provider({ messages,
          tools: tools.map(({ name, description, parameters }) => ({ name, description, parameters })),
          provider: selected.provider, model: selected.model?.modelId, modelConfig: selected.model || undefined,
          signal
        }), signal, timeoutMs);
        if (signal.aborted) return;
        if (response?.fallbackModel) {
          selected.model = response.fallbackModel;
          selected.provider = selected.model.provider;
          j.modelUsed = { id: selected.model.id, label: selected.model.label, provider: selected.provider, fallback: true };
        }
        if (!response?.tool_calls?.length) {
          if (typeof response?.content !== 'string') throw new Error('Model tidak mengembalikan respons teks.');
          j.result = response.content; j.state = 'done'; complete(j, 'Pekerjaan selesai'); return;
        }
        if (!Array.isArray(response.tool_calls) || response.tool_calls.length > 8 || (toolCalls += response.tool_calls.length) > maxCalls) {
          throw new Error('Batas pemanggilan alat NARA tercapai.');
        }
        messages.push({ role: 'assistant', content: response.content || '', tool_calls: response.tool_calls });
        for (const call of response.tool_calls) {
          if (signal.aborted) return;
          const t = registered.find(x => x.name === call.function?.name);
          if (!t) throw new Error('Alat NARA tidak dikenal: ' + String(call.function?.name));
          const args = typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments || '{}') : call.function.arguments || {};
          if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Argumen alat tidak valid.');
          const approved = !t.approval || await ask(j, t.name, args);
          if (signal.aborted) return;
          let result;
          if (!approved) result = { error: 'Tindakan ditolak pengguna.' };
          else {
            const action = t.approval ? (t.name.startsWith('desktop_') || t.name === 'project_run' || t.category === 'plugin' ? 'system.execute' : 'external.write') : 'external.read';
            const decision = decisions.decide({ action, capability: t.skillId, actor: 'humanale-panel' },
              { capabilities: [t.skillId], approvals: t.approval ? ['owner'] : [] });
            const execution = await executor.execute({ skillId: t.skillId, input: args, decision, requestId: j.id });
            if (signal.aborted) return;
            result = execution.status === 'COMPLETED' ? execution.output : { error: execution.reason || execution.status };
            j.events.push({ name: t.name, state: execution.status === 'COMPLETED' ? 'done' : 'error' });
          }
          messages.push({ role: 'tool', name: t.name, tool_call_id: call.id, content: result });
        }
      }
      throw new Error('Batas langkah NARA tercapai.');
    } catch (error) {
      if (!signal.aborted) { j.state = 'error'; j.error = error.message; complete(j, 'Pekerjaan gagal'); }
    } finally {
      for (const t of registered) executor.unregister(t.skillId);
      if (generation && --generation.refs === 0 && generation.retired) dispose(generation);
    }
  }
  function cancel(id) {
    const j = jobs.get(id);
    if (!j) throw new Error('Tugas NARA tidak ditemukan.');
    if (['running', 'waiting'].includes(j.state)) {
      j.state = 'cancelled';
      j.controller.abort();
      j.pending?.resolve(false);
      complete(j, 'Pekerjaan dibatalkan');
    }
    return snapshot(id);
  }
  return {
    status: () => ({ available: typeof provider === 'function', workspace: root(), desktop: desktopTools.map(t => t.name), ...current.registry.inventory() }),
    initialize,
    reloadMcp,
    start({ text, history = [], provider: selectedProvider, modelId, agentId, followDefaults = true } = {}) {
      text = String(text || '').trim();
      if (!text || text.length > 4000 || typeof provider !== 'function') throw new Error('Pesan atau model NARA belum tersedia.');
      const clean = Array.isArray(history) ? history.slice(-10).filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string').map(m => ({ role: m.role, content: m.content.slice(0, 4000) })) : [];
      const j = { id: randomUUID(), state: 'running', pending: null, events: [], result: '', error: '', controller: new AbortController() };
      jobs.set(j.id, j);
      void run(j, text, clean, { selectedProvider, modelId, agentId, followDefaults });
      return snapshot(j.id);
    },
    job: snapshot,
    approve({ id, approvalId, allowed }) {
      const j = jobs.get(id);
      if (!j?.pending || j.pending.id !== approvalId || typeof allowed !== 'boolean') throw new Error('Persetujuan tidak ditemukan.');
      j.pending.resolve(allowed); return snapshot(id);
    },
    cancel,
    close() {
      closed = true;
      for (const j of jobs.values()) if (['running', 'waiting'].includes(j.state)) cancel(j.id);
      for (const generation of [...generations]) dispose(generation);
      for (const client of mcpClients) client?.close?.();
    }
  };
}
