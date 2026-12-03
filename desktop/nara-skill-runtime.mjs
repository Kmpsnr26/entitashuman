import { randomUUID } from 'node:crypto';
import { createSkillRegistry } from '../nara-core/skills/registry.js';
import { NARA_SKILLS } from '../nara-core/brain/skill-registry.js';
import { createSkillExecutor } from '../nara-core/execution/index.js';

const EXTRA_SKILLS = Object.freeze([
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    category: 'connection',
    region: 'CHATGPT'
  }
]);

const CLOUD_SKILLS = new Set(['chatgpt', 'copilot', 'agents']);
const LOCAL_SKILL_IDS = Object.freeze(['reasoning', 'planner', 'bug-hunter']);
const BRAIN_SKILLS = Object.freeze(Object.values(NARA_SKILLS).map(skill => ({
  id: skill.id,
  label: skill.label,
  category: skill.group,
  region: skill.region
})));
const MAX_PROMPT_CHARS = 4000;

function normalizeRequest(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Input skill harus berupa objek.');
  }
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  if (!message || message.length > MAX_PROMPT_CHARS) {
    throw new TypeError('Pesan skill harus berisi 1–4000 karakter.');
  }
  const history = Array.isArray(input.history)
    ? input.history.slice(-10)
      .filter(item => item && ['user', 'assistant'].includes(item.role)
        && typeof item.content === 'string' && item.content.length <= 8000)
      .map(item => ({ role: item.role, content: item.content }))
    : [];
  return {
    message,
    history,
    ...(input.memoryContext && typeof input.memoryContext === 'object'
      ? { memoryContext: input.memoryContext }
      : {})
  };
}

function requireBridge(bridges, id) {
  const bridge = bridges?.[id];
  if (!bridge || typeof bridge.ask !== 'function') {
    throw new Error('Bridge provider ' + id + ' belum tersedia di runtime.');
  }
  return bridge;
}

function localPrompt(skillId, message) {
  if (skillId === 'planner') {
    return 'Susun rencana yang ringkas, berurutan, memiliki dependensi dan kriteria selesai. Jangan mengklaim telah menjalankan langkah apa pun.\n\nPermintaan:\n' + message;
  }
  if (skillId === 'bug-hunter') {
    return 'Analisis gejala, kemungkinan penyebab, bukti yang dibutuhkan, dan langkah diagnosis yang aman. Jangan mengklaim telah memperbaiki kode.\n\nLaporan:\n' + message;
  }
  return message;
}

function safeAgentStages(stages) {
  if (!Array.isArray(stages)) return [];
  return stages.slice(0, 8).map(stage => ({
    role: String(stage?.role || '').slice(0, 40),
    agent: String(stage?.agent || '').slice(0, 80),
    completed: typeof stage?.text === 'string' && Boolean(stage.text.trim())
  }));
}

export function createNaraSkillRuntime({
  bridges,
  agentHub,
  agentCoordinator = null,
  nara = null,
  limits = {}
} = {}) {
  if (!bridges || typeof bridges !== 'object') {
    throw new TypeError('NARA Skill Runtime membutuhkan provider bridges.');
  }

  const registry = createSkillRegistry({
    skills: [...BRAIN_SKILLS, ...EXTRA_SKILLS]
  });
  const bus = {
    emit(event, payload = {}, metadata = {}) {
      try {
        nara?.dispatch?.(event, payload, {
          source: 'nara-skill-runtime',
          ...metadata
        });
      } catch {
        // Telemetry failure must not change the skill execution result.
      }
    }
  };
  const executor = createSkillExecutor({
    registry,
    bus,
    limits: {
      maxConcurrent: 2,
      defaultTimeoutMs: 120000,
      maxTimeoutMs: 31 * 60 * 1000,
      maxInputBytes: 32 * 1024,
      maxOutputBytes: 64 * 1024,
      historyLimit: 100,
      ...limits
    }
  });

  for (const skillId of LOCAL_SKILL_IDS) {
    executor.register({
      id: skillId,
      timeoutMs: 120000,
      description: 'Inferensi percakapan lokal melalui AleCore Local / Ollama',
      handler: async input => {
        const request = normalizeRequest(input);
        const result = await requireBridge(bridges, 'alecore-local').ask({
          ...request,
          message: localPrompt(skillId, request.message)
        });
        if (!result || typeof result.text !== 'string' || !result.text.trim()) {
          throw new Error('AleCore Local tidak mengembalikan hasil yang dapat diverifikasi.');
        }
        return {
          provider: 'alecore-local',
          model: typeof result.model === 'string' ? result.model : null,
          text: result.text.trim()
        };
      }
    });
  }

  executor.register({
    id: 'chatgpt',
    timeoutMs: 120000,
    description: 'Permintaan percakapan online melalui ChatGPT / Codex CLI',
    handler: async input => {
      if (input.allowCloud !== true) {
        throw new Error('Izin cloud per pesan diperlukan untuk ChatGPT.');
      }
      const request = normalizeRequest(input);
      const result = await requireBridge(bridges, 'chatgpt').ask(request);
      if (!result || typeof result.text !== 'string' || !result.text.trim()) {
        throw new Error('ChatGPT tidak mengembalikan hasil yang dapat diverifikasi.');
      }
      return { provider: 'chatgpt', text: result.text.trim() };
    }
  });

  executor.register({
    id: 'copilot',
    timeoutMs: 120000,
    description: 'Permintaan percakapan online melalui GitHub Copilot CLI',
    handler: async input => {
      if (input.allowCloud !== true) {
        throw new Error('Izin cloud per pesan diperlukan untuk GitHub Copilot.');
      }
      const request = normalizeRequest(input);
      const result = await requireBridge(bridges, 'copilot').ask(request);
      if (!result || typeof result.text !== 'string' || !result.text.trim()) {
        throw new Error('GitHub Copilot tidak mengembalikan hasil yang dapat diverifikasi.');
      }
      return { provider: 'copilot', text: result.text.trim() };
    }
  });

  executor.register({
    id: 'agents',
    timeoutMs: 31 * 60 * 1000,
    description: 'Planner → Worker → Reviewer melalui NARA Goal/Task and Autopilot dalam mode analisis baca-saja',
    handler: async input => {
      if (input.allowCloud !== true) {
        throw new Error('Izin cloud per pesan diperlukan untuk Agent Hub.');
      }
      if (!agentHub || typeof agentHub.availableStructuredExecutors !== 'function'
        || !agentCoordinator || typeof agentCoordinator.run !== 'function'
        || typeof agentCoordinator.canRun !== 'function') {
        throw new Error('Developer Agent Hub belum tersedia.');
      }
      if (typeof agentHub.projectRootReady !== 'function' || !await agentHub.projectRootReady()) {
        throw new Error('Pilih checkout Git proyek sebelum menjalankan Agent Hub.');
      }
      const available = await agentHub.availableStructuredExecutors();
      const distinct = [...new Set(available)];
      if (distinct.length < 2) {
        throw new Error('Agent Hub memerlukan minimal dua executor berbeda yang siap dan terautentikasi.');
      }
      if (!agentCoordinator.canRun()) {
        throw new Error('NARA Autopilot sedang menjalankan task lain atau belum siap.');
      }
      const request = normalizeRequest(input);
      const result = await agentCoordinator.run({
        id: 'humanale-orchestrator',
        prompt: request.message,
        mode: 'analyze',
        memoryContext: request.memoryContext || null
      });
      if (!result || typeof result.text !== 'string' || !result.text.trim()) {
        throw new Error('Pipeline Agent Hub tidak menghasilkan laporan yang dapat diverifikasi.');
      }
      const stages = Array.isArray(result.stages) ? result.stages : [];
      const completedStage = role => stages.find(stage =>
        stage?.role === role
        && typeof stage?.agent === 'string' && stage.agent.trim()
        && typeof stage?.text === 'string' && stage.text.trim()
      );
      const planner = completedStage('planner');
      const worker = completedStage('worker');
      const reviewer = completedStage('reviewer');
      if (!planner || !worker || !reviewer || worker.agent === reviewer.agent) {
        throw new Error('Kolaborasi Agent belum terbukti: Planner, Worker, dan Reviewer harus memiliki hasil nyata; Reviewer harus berbeda dari Worker.');
      }
      return {
        provider: 'specialist-agents',
        mode: 'analyze',
        nara: result.nara || null,
        stages: safeAgentStages([planner, worker, reviewer]),
        text: result.text.trim()
      };
    }
  });

  const registered = new Set(executor.list().map(item => item.id));

  function snapshot() {
    const catalog = registry.snapshot();
    const skills = catalog.skills.map(skill => {
      const executable = registered.has(skill.id);
      const runtime = registry.get(skill.id);
      return {
        ...skill,
        executable,
        runtimeState: !executable
          ? 'not-integrated'
          : !runtime?.enabled ? 'disabled' : runtime.status,
        runs: Number(runtime?.runs) || 0,
        successes: Number(runtime?.successes) || 0,
        failures: Number(runtime?.failures) || 0,
        lastDurationMs: Number.isFinite(runtime?.lastDurationMs) ? runtime.lastDurationMs : null
      };
    });
    return Object.freeze({
      version: 1,
      mode: 'desktop-runtime',
      catalog: Object.freeze({
        total: skills.length,
        executable: skills.filter(item => item.executable).length,
        notIntegrated: skills.filter(item => !item.executable).length
      }),
      skills: Object.freeze(skills),
      executor: executor.snapshot()
    });
  }

  async function execute({ skillId, input = {}, allowCloud = false } = {}) {
    const id = String(skillId || '').trim();
    const requiresCloud = CLOUD_SKILLS.has(id);
    const permitted = !requiresCloud || allowCloud === true;
    const record = await executor.execute({
      skillId: id,
      input: {
        ...(input && typeof input === 'object' && !Array.isArray(input) ? input : {}),
        allowCloud: allowCloud === true
      },
      decision: {
        id: 'decision-' + randomUUID(),
        outcome: permitted ? 'ALLOW' : 'BLOCK',
        capability: id
      }
    });
    return Object.freeze({
      ok: record.status === 'COMPLETED',
      execution: record,
      output: record.output
    });
  }

  return Object.freeze({
    execute,
    snapshot,
    recent: options => executor.recent(options),
    stop() {
      // Individual provider bridges own their process and abort lifecycles.
    }
  });
}
