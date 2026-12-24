import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const empty = () => ({ version: 1, models: [], agents: [], mcpServers: [], defaults: { modelId: '', agentId: '' } });
const copy = value => structuredClone(value);
const fail = message => { throw new Error(message); };
function string(value, name, max, required = false) {
  if (value == null) value = '';
  if (typeof value !== 'string') fail(name + ' harus berupa teks.');
  const result = value.trim();
  if ((required && !result) || result.length > max) fail(name + ' tidak valid.');
  return result;
}
function number(value, name) {
  if (value === '' || value == null) return 0;
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0 || result > 2147483647) fail(name + ' harus berupa bilangan bulat nonnegatif.');
  return result;
}
function names(value, name) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 64) fail(name + ' tidak valid.');
  return [...new Set(value.map(item => string(item, name, 128, true)))];
}
function modelValue(value, id) {
  const provider = string(value.provider, 'Penyedia', 80, true).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(provider)) fail('ID penyedia tidak valid.');
  const modelId = string(value.modelId, 'ID model', 200, true);
  return {
    id, provider, modelId,
    label: string(value.label, 'Nama model', 120) || modelId,
    fallbackModelId: string(value.fallbackModelId, 'Model cadangan', 128),
    contextWindow: number(value.contextWindow, 'Jendela konteks'),
    capabilities: {
      streaming: value.capabilities?.streaming === true,
      tools: value.capabilities?.tools === true,
      vision: value.capabilities?.vision === true
    },
    limits: {
      maxOutputTokens: number(value.limits?.maxOutputTokens, 'Batas token keluaran'),
      timeoutMs: number(value.limits?.timeoutMs, 'Batas waktu'),
      maxCalls: number(value.limits?.maxCalls, 'Batas panggilan')
    }
  };
}
function agentValue(value, id, models) {
  const modelId = string(value.modelId, 'Pilihan model', 128);
  if (modelId && !models.some(model => model.id === modelId)) fail('Model untuk agen tidak ditemukan.');
  return {
    id, name: string(value.name, 'Nama agen', 120, true),
    instruction: string(value.instruction, 'Instruksi agen', 16000, true),
    modelId, tools: names(value.tools, 'Alat'), skills: names(value.skills, 'Keterampilan'),
    plugins: names(value.plugins, 'Plugin'),
    limits: { timeoutMs: number(value.limits?.timeoutMs, 'Batas waktu'), maxCalls: number(value.limits?.maxCalls, 'Batas panggilan') }
  };
}
function mcpValue(value) {
  const id = string(value.id, 'ID MCP', 80, true);
  if (!/^[a-z][a-z0-9._-]{0,79}$/.test(id)) fail('ID MCP harus diawali huruf kecil dan hanya berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung.');
  const args = value.args ?? [];
  if (!Array.isArray(args) || args.length > 64 || args.some(arg => typeof arg !== 'string' || arg.length > 4096)) {
    fail('Argumen MCP harus berupa daftar teks.');
  }
  const timeoutMs = number(value.timeoutMs, 'Batas waktu MCP');
  return {
    id, command: string(value.command, 'Perintah MCP', 1024, true), args: [...args],
    cwd: string(value.cwd, 'Direktori kerja MCP', 1024), enabled: value.enabled === true,
    timeoutMs: timeoutMs || 30000
  };
}

// The caller supplies an application-data file path. Only the fields above are persisted.
export function createModelAgentStore({ filePath } = {}) {
  if (!filePath || typeof filePath !== 'string') throw new Error('Lokasi penyimpanan diperlukan.');
  let pending = Promise.resolve();
  function serial(operation) {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  }
  async function read() {
    let raw;
    try { raw = await readFile(filePath, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return empty(); throw error; }
    const state = JSON.parse(raw);
    if (state?.version !== 1 || !Array.isArray(state.models) || !Array.isArray(state.agents) || !state.defaults) {
      fail('Data model dan agen tidak dikenali.');
    }
    if (state.mcpServers == null) state.mcpServers = [];
    if (!Array.isArray(state.mcpServers)) fail('Data server MCP tidak dikenali.');
    return state;
  }
  async function write(state) {
    await mkdir(dirname(filePath), { recursive: true });
    const temporary = filePath + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, JSON.stringify(state, null, 2) + '\n', 'utf8');
      await rename(temporary, filePath);
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }
  function save(kind, value) {
    return serial(async () => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Data tidak valid.');
      const state = await read();
      const existingId = string(value.id, 'ID', 128);
      const index = existingId ? state[kind].findIndex(item => item.id === existingId) : -1;
      if (existingId && index < 0) fail('Data yang akan diubah tidak ditemukan.');
      const id = existingId || randomUUID();
      const item = kind === 'models' ? modelValue(value, id) : agentValue(value, id, state.models);
      if (kind === 'models' && item.fallbackModelId) {
        let current = item.fallbackModelId;
        const visited = new Set([id]);
        while (current) {
          if (visited.has(current)) fail('Rantai model cadangan tidak boleh membentuk siklus.');
          visited.add(current);
          const referenced = state.models.find(model => model.id === current);
          if (!referenced) fail('Model cadangan tidak ditemukan.');
          current = referenced.fallbackModelId || '';
        }
      }
      if (index < 0) state[kind].push(item); else state[kind][index] = item;
      await write(state);
      return copy(item);
    });
  }
  function remove(kind, rawId) {
    return serial(async () => {
      const id = string(rawId, 'ID', 128, true);
      const state = await read();
      const index = state[kind].findIndex(item => item.id === id);
      if (index < 0) fail('Data tidak ditemukan.');
      if (kind === 'models' && state.agents.some(agent => agent.modelId === id)) {
        fail('Model masih dipakai agen. Ubah pilihan model pada agen terlebih dahulu.');
      }
      if (kind === 'models' && state.models.some(model => model.fallbackModelId === id)) {
        fail('Model masih dipakai sebagai cadangan. Ubah pilihan model cadangan terlebih dahulu.');
      }
      state[kind].splice(index, 1);
      const key = kind === 'models' ? 'modelId' : 'agentId';
      if (state.defaults[key] === id) state.defaults[key] = '';
      await write(state);
      return true;
    });
  }
  return {
    list: () => serial(async () => copy(await read())),
    saveModel: value => save('models', value),
    saveAgent: value => save('agents', value),
    deleteModel: id => remove('models', id),
    deleteAgent: id => remove('agents', id),
    saveMcpServer: value => serial(async () => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Data MCP tidak valid.');
      const item = mcpValue(value);
      const state = await read();
      const index = state.mcpServers.findIndex(server => server.id === item.id);
      if (index < 0) state.mcpServers.push(item); else state.mcpServers[index] = item;
      await write(state);
      return copy(item);
    }),
    deleteMcpServer: rawId => serial(async () => {
      const id = string(rawId, 'ID MCP', 80, true);
      const state = await read();
      const index = state.mcpServers.findIndex(server => server.id === id);
      if (index < 0) fail('Server MCP tidak ditemukan.');
      state.mcpServers.splice(index, 1);
      await write(state);
      return true;
    }),
    setDefault: selection => serial(async () => {
      if (!selection || typeof selection !== 'object') fail('Pilihan tidak valid.');
      const state = await read();
      const next = { ...state.defaults };
      for (const [key, kind] of [['modelId', 'models'], ['agentId', 'agents']]) {
        if (!(key in selection)) continue;
        const id = string(selection[key], 'Pilihan', 128);
        if (id && !state[kind].some(item => item.id === id)) fail('Pilihan tidak ditemukan.');
        next[key] = id;
      }
      state.defaults = next;
      await write(state);
      return copy(next);
    })
  };
}
