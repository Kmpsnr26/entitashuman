import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createSkillExecutor } from '../nara-core/execution/index.js';
import { createDecisionEngine } from '../nara-core/decision/index.js';

const string = { type: 'string' };
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const tool = (name, description, parameters, approval, run) => ({ name, description, parameters, approval, run });

function projectTools(root) {
  async function resolve(relative = '.', newFile = false) {
    if (typeof relative !== 'string' || path.isAbsolute(relative)) throw new Error('Gunakan path relatif.');
    const base = await fs.realpath(root);
    const target = path.resolve(base, relative);
    const inside = p => { const rel = path.relative(base, p); return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)); };
    if (!inside(target)) throw new Error('Path di luar proyek.');
    let actual;
    try { actual = await fs.realpath(target); }
    catch (e) {
      if (!newFile || e.code !== 'ENOENT') throw e;
      actual = path.join(await fs.realpath(path.dirname(target)), path.basename(target));
    }
    if (!inside(actual)) throw new Error('Path di luar proyek.');
    return actual;
  }
  return [
    tool('project_list', 'Daftar berkas direktori proyek.', schema({ path: string }), false, async a =>
      (await fs.readdir(await resolve(a.path || '.'), { withFileTypes: true })).slice(0, 200).map(x => ({ name: x.name, directory: x.isDirectory() }))),
    tool('project_read', 'Baca berkas teks proyek.', schema({ path: string }, ['path']), false, async a => {
      const file = await resolve(a.path), stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > 24000) throw new Error('Berkas maksimal 24 KB.');
      return fs.readFile(file, 'utf8');
    }),
    tool('project_write', 'Tulis berkas teks. overwrite harus true untuk mengganti.', schema({ path: string, content: string, overwrite: { type: 'boolean' } }, ['path', 'content']), true, async a => {
      if (typeof a.content !== 'string' || Buffer.byteLength(a.content) > 20000) throw new Error('Isi maksimal 20 KB.');
      await fs.writeFile(await resolve(a.path, true), a.content, { flag: a.overwrite === true ? 'w' : 'wx' });
      return { path: a.path, written: true };
    }),
    tool('project_mkdir', 'Buat direktori proyek.', schema({ path: string }, ['path']), true, async a => {
      await fs.mkdir(await resolve(a.path, true)); return { path: a.path };
    }),
    tool('project_scripts', 'Daftar script npm proyek.', schema({}), false, async () =>
      Object.keys(JSON.parse(await fs.readFile(await resolve('package.json'), 'utf8')).scripts || {})),
    tool('project_run', 'Jalankan script npm yang terdaftar pada proyek.', schema({ name: string }, ['name']), true, async a => {
      const pkg = JSON.parse(await fs.readFile(await resolve('package.json'), 'utf8'));
      if (!/^[a-zA-Z0-9:_-]+$/.test(a.name) || !Object.hasOwn(pkg.scripts || {}, a.name)) throw new Error('Script tidak terdaftar.');
      const candidates = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), path.join(path.dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')];
      let cli;
      for (const candidate of candidates.filter(Boolean)) if (candidate.endsWith('npm-cli.js')) {
        try { await fs.access(candidate); cli = candidate; break; } catch {}
      }
      if (!cli) throw new Error('npm CLI tidak ditemukan.');
      return new Promise((resolveResult, reject) => {
        const child = spawn(process.execPath, [cli, 'run', a.name], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '', timedOut = false;
        const append = chunk => { output = (output + chunk.toString()).slice(-24000); };
        child.stdout.on('data', append); child.stderr.on('data', append);
        const timer = setTimeout(() => { timedOut = true; child.kill(); }, 110000);
        child.once('error', e => { clearTimeout(timer); reject(e); });
        child.once('close', exitCode => { clearTimeout(timer); resolveResult({ exitCode, timedOut, output }); });
      });
    })
  ];
}

export function createNaraConversationRuntime({ workspaceRoot, desktopTools = [], provider, nara } = {}) {
  const jobs = new Map();
  const executor = createSkillExecutor({ bus: nara?.bus, limits: { maxTimeoutMs: 180000, maxOutputBytes: 4 * 1024 * 1024 } });
  const decisions = createDecisionEngine({ bus: nara?.bus });
  const root = () => path.resolve(typeof workspaceRoot === 'function' ? workspaceRoot() : workspaceRoot || process.cwd());
  function snapshot(id) {
    const j = jobs.get(id);
    if (!j) throw new Error('Tugas NARA tidak ditemukan.');
    const { resolve, ...pending } = j.pending || {};
    return { id, state: j.state, pending: j.pending ? pending : null, events: j.events, result: j.result, error: j.error };
  }
  function ask(j, name, args) {
    j.state = 'waiting';
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(false), 300000);
      const finish = allowed => { clearTimeout(timer); j.pending = null; j.state = 'running'; resolve(allowed); };
      j.pending = { id: randomUUID(), name, args, resolve: finish };
    });
  }
  async function run(j, text, history, selectedProvider) {
    const workspace = root();
    const tools = [...projectTools(workspace), ...desktopTools];
    const registered = [];
    for (const t of tools) {
      const id = t.name + ':' + j.id;
      executor.register({ id, timeoutMs: 150000, handler: args => t.run(args) });
      registered.push({ ...t, skillId: id });
    }
    nara?.startWork({ id: j.id, label: text.slice(0, 100) });
    const messages = [{ role: 'system', content: 'Anda NARA Core. Gunakan alat yang tersedia untuk pekerjaan nyata. Laporkan hasil dengan jujur.' },
      ...history, { role: 'user', content: text }];
    try {
      for (let step = 0; step < 12; step++) {
        const response = await provider({ messages, tools: tools.map(({ name, description, parameters }) => ({ name, description, parameters })), provider: selectedProvider });
        if (!response?.tool_calls?.length) {
          if (typeof response?.content !== 'string') throw new Error('Model tidak mengembalikan respons teks.');
          j.result = response.content; j.state = 'done'; nara?.completeWork({ label: 'Pekerjaan selesai' }); return;
        }
        messages.push({ role: 'assistant', content: response.content || '', tool_calls: response.tool_calls });
        for (const call of response.tool_calls) {
          const t = registered.find(x => x.name === call.function?.name);
          if (!t) throw new Error('Alat NARA tidak dikenal: ' + String(call.function?.name));
          const args = JSON.parse(call.function.arguments || '{}');
          if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Argumen alat tidak valid.');
          const approved = !t.approval || await ask(j, t.name, args);
          let result;
          if (!approved) result = { error: 'Tindakan ditolak pengguna.' };
          else {
            const action = t.approval ? (t.name.startsWith('desktop_') || t.name === 'project_run' ? 'system.execute' : 'external.write') : 'external.read';
            const decision = decisions.decide({ action, capability: t.skillId, actor: 'humanale-panel' },
              { capabilities: [t.skillId], approvals: t.approval ? ['owner'] : [] });
            const execution = await executor.execute({ skillId: t.skillId, input: args, decision, requestId: j.id });
            result = execution.status === 'COMPLETED' ? execution.output : { error: execution.reason || execution.status };
            j.events.push({ name: t.name, state: execution.status === 'COMPLETED' ? 'done' : 'error' });
          }
          messages.push({ role: 'tool', name: t.name, tool_call_id: call.id, content: result });
        }
      }
      throw new Error('Batas langkah NARA tercapai.');
    } finally {
      for (const t of registered) executor.unregister(t.skillId);
    }
  }
  return {
    status: () => ({ available: typeof provider === 'function', workspace: root(), desktop: desktopTools.map(t => t.name) }),
    start({ text, history = [], provider: selectedProvider } = {}) {
      text = String(text || '').trim();
      if (!text || text.length > 4000 || typeof provider !== 'function') throw new Error('Pesan atau model NARA belum tersedia.');
      const clean = Array.isArray(history) ? history.slice(-10).filter(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string').map(m => ({ role: m.role, content: m.content.slice(0, 4000) })) : [];
      const j = { id: randomUUID(), state: 'running', pending: null, events: [], result: '', error: '' };
      jobs.set(j.id, j);
      run(j, text, clean, selectedProvider).catch(e => { j.state = 'error'; j.error = e.message; try { nara?.completeWork({ label: 'Pekerjaan gagal' }); } catch {} });
      return snapshot(j.id);
    },
    job: snapshot,
    approve({ id, approvalId, allowed }) {
      const j = jobs.get(id);
      if (!j?.pending || j.pending.id !== approvalId || typeof allowed !== 'boolean') throw new Error('Persetujuan tidak ditemukan.');
      j.pending.resolve(allowed); return snapshot(id);
    },
    close() { for (const j of jobs.values()) j.pending?.resolve(false); }
  };
}
