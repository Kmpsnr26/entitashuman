import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const string = { type: 'string' };
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const tool = (name, description, parameters, approval, run) => ({ name, description, parameters, approval, run });

export function createProjectTools(root) {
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
    tool('project_run', 'Jalankan script npm yang terdaftar pada proyek.', schema({ name: string }, ['name']), true, async (a, { signal } = {}) => {
      const pkg = JSON.parse(await fs.readFile(await resolve('package.json'), 'utf8'));
      if (!/^[a-zA-Z0-9:_-]+$/.test(a.name) || !Object.hasOwn(pkg.scripts || {}, a.name)) throw new Error('Script tidak terdaftar.');
      const pathDirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
      const directories = [path.dirname(process.execPath), ...pathDirs];
      const candidates = [process.env.npm_execpath, ...directories.flatMap(dir => [
        path.join(dir, 'node_modules/npm/bin/npm-cli.js'), path.join(dir, '../lib/node_modules/npm/bin/npm-cli.js')
      ])];
      let cli;
      for (const candidate of candidates.filter(Boolean)) if (candidate.endsWith('npm-cli.js')) {
        try { await fs.access(candidate); cli = candidate; break; } catch {}
      }
      if (!cli) throw new Error('npm CLI tidak ditemukan.');
      let node = process.execPath;
      if (process.versions.electron) for (const dir of pathDirs) {
        const candidate = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
        try { await fs.access(candidate); node = candidate; break; } catch {}
      }
      return new Promise((resolveResult, reject) => {
        const env = process.versions.electron && node === process.execPath
          ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env;
        const child = spawn(node, [cli, 'run', a.name], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '', timedOut = false;
        const append = chunk => { output = (output + chunk.toString()).slice(-24000); };
        child.stdout.on('data', append); child.stderr.on('data', append);
        const stop = () => child.kill();
        if (signal?.aborted) stop();
        else signal?.addEventListener('abort', stop, { once: true });
        const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); };
        const timer = setTimeout(() => { timedOut = true; child.kill(); }, 110000);
        child.once('error', e => { cleanup(); reject(e); });
        child.once('close', exitCode => { cleanup(); resolveResult({ exitCode, timedOut, output }); });
      });
    })
  ];
}

// A local MCP server uses newline-delimited JSON-RPC over its standard streams.
export function createMcpStdioClient({ id, command, args = [], cwd, enabled = true, timeoutMs = 30000 } = {}) {
  timeoutMs = Math.max(1000, Math.min(120000, Number(timeoutMs) || 30000));
  let child = null, connecting = null, sequence = 0, buffer = '';
  const pending = new Map();
  function rejectAll(error) {
    for (const request of pending.values()) request.finish(error);
    pending.clear();
  }
  function write(message) {
    if (!child?.stdin?.writable) throw new Error('Server MCP belum terhubung.');
    child.stdin.write(JSON.stringify(message) + '\n');
  }
  function request(method, params = {}, signal) {
    if (signal?.aborted) return Promise.reject(new Error('Permintaan MCP dibatalkan.'));
    const requestId = ++sequence;
    return new Promise((resolve, reject) => {
      const abort = () => {
        try { write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId } }); } catch {}
        finish(new Error('Permintaan MCP dibatalkan.'));
      };
      const timer = setTimeout(() => finish(new Error('Server MCP tidak merespons.')), timeoutMs);
      const finish = (error, result) => {
        if (!pending.delete(requestId)) return;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        error ? reject(error) : resolve(result);
      };
      pending.set(requestId, { finish });
      signal?.addEventListener('abort', abort, { once: true });
      try { write({ jsonrpc: '2.0', id: requestId, method, params }); }
      catch (error) { finish(error); }
    });
  }
  function connect() {
    if (connecting) return connecting;
    if (!enabled || typeof command !== 'string' || !command || !Array.isArray(args)) {
      return Promise.reject(new Error('Konfigurasi server MCP tidak tersedia.'));
    }
    connecting = (async () => {
      const processHandle = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      child = processHandle;
      processHandle.stdin.on('error', () => {});
      processHandle.stderr.on('data', () => {});
      processHandle.stdout.setEncoding('utf8');
      processHandle.stdout.on('data', chunk => {
        buffer += chunk;
        if (buffer.length > 4 * 1024 * 1024) {
          rejectAll(new Error('Respons MCP terlalu besar.')); processHandle.kill(); return;
        }
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          let message;
          try { message = JSON.parse(line); } catch { continue; }
          if (message.method && message.id !== undefined) {
            try { write(message.method === 'ping'
              ? { jsonrpc: '2.0', id: message.id, result: {} }
              : { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not supported' } }); } catch {}
          } else if (message.id !== undefined) {
            const entry = pending.get(message.id);
            entry?.finish(message.error ? new Error(message.error.message || 'Permintaan MCP gagal.') : null, message.result);
          }
        }
      });
      const ended = error => {
        if (child !== processHandle) return;
        child = null; connecting = null; buffer = '';
        rejectAll(error instanceof Error ? error : new Error('Server MCP berhenti.'));
      };
      processHandle.once('error', ended);
      processHandle.once('close', () => ended(new Error('Server MCP berhenti.')));
      try {
        await request('initialize', {
          protocolVersion: '2025-11-25', capabilities: {},
          clientInfo: { name: 'HumanALE', version: '1.0.0' }
        });
        write({ jsonrpc: '2.0', method: 'notifications/initialized' });
      } catch (error) {
        processHandle.kill();
        throw error;
      }
    })();
    connecting.catch(() => { connecting = null; });
    return connecting;
  }
  return {
    id, enabled,
    async listTools() {
      await connect();
      const tools = [];
      let cursor;
      for (let page = 0; page < 20; page++) {
        const result = await request('tools/list', cursor ? { cursor } : {});
        if (Array.isArray(result?.tools)) tools.push(...result.tools);
        cursor = result?.nextCursor;
        if (!cursor) break;
      }
      return tools;
    },
    async callTool({ name, arguments: args = {}, signal } = {}) {
      await connect();
      return request('tools/call', { name, arguments: args }, signal);
    },
    close() {
      const active = child;
      child = null; connecting = null; buffer = '';
      rejectAll(new Error('Server MCP ditutup.'));
      active?.kill();
    }
  };
}

const cleanName = value => String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
const callable = item => item && typeof item.run === 'function' && item.parameters && typeof item.parameters === 'object';

export function createNaraToolRegistry({ workspaceRoot, desktopTools = [], plugins = [], skills = [], mcpClients = [], mcpServers = [] } = {}) {
  const ownedClients = mcpServers.map(createMcpStdioClient);
  const clients = [...mcpClients, ...ownedClients];
  const pluginStates = new Map();
  let loaded = [], initialization, closed = false;
  const root = () => path.resolve(typeof workspaceRoot === 'function' ? workspaceRoot() : workspaceRoot || process.cwd());
  const skillDefinitions = () => [
    {
      id: 'project.overview', description: 'Ringkas berkas utama dan script proyek.', parameters: schema({}), approval: false,
      async run(_args, { workspace } = {}) {
        const project = createProjectTools(workspace || root());
        const entries = await project.find(t => t.name === 'project_list').run({});
        let scripts = [];
        try { scripts = await project.find(t => t.name === 'project_scripts').run({}); } catch {}
        return { entries, scripts };
      }
    },
    {
      id: 'project.verify', description: 'Jalankan script test yang terdaftar dalam proyek.', parameters: schema({}), approval: true,
      async run(_args, context = {}) { return createProjectTools(context.workspace || root()).find(t => t.name === 'project_run').run({ name: 'test' }, context); }
    },
    ...skills
  ];
  function add(item, category, ownerId) {
    if (!callable(item)) return;
    const name = cleanName(item.name);
    if (!name || loaded.some(t => t.name === name)) return;
    loaded.push({ ...item, name, approval: item.approval !== false, category, ownerId });
  }
  function rebuild() {
    loaded = [];
    for (const item of createProjectTools(root())) add({ ...item, run: (args, context = {}) =>
      createProjectTools(context.workspace || root()).find(t => t.name === item.name).run(args, context) }, 'tool', item.name);
    for (const item of desktopTools) add(item, 'tool', item.name);
    for (const item of skillDefinitions()) if (item.enabled !== false && item.id) {
      add({ ...item, name: 'skill_' + cleanName(item.id) }, 'skill', item.id);
    }
    for (const plugin of plugins) if (plugin?.enabled !== false && plugin?.id) {
      pluginStates.set(plugin.id, { id: plugin.id, state: 'ready', type: 'plugin' });
      for (const item of plugin.tools || []) if (item?.name) {
        add({ ...item, name: 'plugin_' + cleanName(plugin.id) + '_' + cleanName(item.name) }, 'plugin', plugin.id);
      }
    }
  }
  rebuild();
  async function initialize() {
    if (closed) throw new Error('Daftar alat NARA sudah ditutup.');
    if (!initialization) initialization = (async () => {
      rebuild();
      const results = await Promise.all(clients.map(async client => {
        if (!client?.id || client.enabled === false) return null;
        try {
          const tools = await client.listTools();
          return { client, tools };
        } catch (error) { return { client, error }; }
      }));
      if (closed) return;
      for (const result of results) {
        if (!result) continue;
        const { client, tools, error } = result;
        if (error) {
          pluginStates.set(client.id, { id: client.id, state: 'error', type: 'mcp', error: error.message });
        } else {
          for (const item of tools) if (item?.name && item.inputSchema) {
            add({
              name: 'mcp_' + cleanName(client.id) + '_' + cleanName(item.name),
              description: item.description || item.name, parameters: item.inputSchema, approval: true,
              run: (args, { signal } = {}) => client.callTool({ name: item.name, arguments: args, signal })
            }, 'plugin', client.id);
          }
          pluginStates.set(client.id, { id: client.id, state: 'ready', type: 'mcp' });
        }
      }
    })();
    return initialization;
  }
  function list(agent) {
    return loaded.filter(t => !agent || (t.category === 'tool' ? agent.tools?.includes(t.ownerId)
      : t.category === 'skill' ? agent.skills?.includes(t.ownerId) : agent.plugins?.includes(t.ownerId)));
  }
  function inventory() {
    return {
      tools: loaded.map(({ name, description, category, ownerId }) => ({ name, description, category, id: ownerId })),
      skills: loaded.filter(t => t.category === 'skill').map(t => ({ id: t.ownerId, name: t.name, description: t.description })),
      plugins: [...pluginStates.values()].map(p => ({ ...p }))
    };
  }
  return {
    initialize, list, inventory,
    close({ closeInjected = true } = {}) {
      closed = true;
      for (const client of [...ownedClients, ...(closeInjected ? mcpClients : [])]) client?.close?.();
    }
  };
}
