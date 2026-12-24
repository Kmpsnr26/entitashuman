import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const index = process.argv.indexOf('--server-entry');
if (!process.argv.includes('--live') || index < 0 || !process.argv[index + 1]) {
  console.error('Gunakan --live --server-entry <path index.js server filesystem MCP>.');
  process.exit(2);
}
const rootIndex = process.argv.indexOf('--app-root');
const appRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1] || '') : path.resolve(import.meta.dirname, '..');
const load = file => import(pathToFileURL(path.join(appRoot, 'desktop', file)).href);
const [{ ChatGPTBridge }, { createNaraModelAdapter }, { createNaraConversationRuntime }] = await Promise.all([
  load('bridge.mjs'), load('nara-model-adapter.mjs'), load('nara-conversation-runtime.mjs')
]);
const serverEntry = path.resolve(process.argv[index + 1]);
const workspace = await mkdtemp(path.join(tmpdir(), 'humanale-live-mcp-'));
const marker = 'HUMANALE-MCP-OK';
await writeFile(path.join(workspace, 'hasil.txt'), marker, 'utf8');
const bridge = new ChatGPTBridge();
const model = createNaraModelAdapter({ bridges: { chatgpt: bridge } });
const runtime = createNaraConversationRuntime({
  workspaceRoot: workspace,
  mcpServers: [{ id: 'filesystem', command: process.execPath, args: [serverEntry, workspace], cwd: workspace, timeoutMs: 15000 }],
  modelStore: { list: async () => ({ models: [], defaults: {}, agents: [{ id: 'live-check',
    instruction: 'Baca berkas melalui alat filesystem yang disediakan.', tools: [], skills: [], plugins: ['filesystem'],
    limits: { maxCalls: 4, timeoutMs: 120000 } }] }) },
  provider: request => model({ ...request, tools: request.tools.filter(t => /_read_(?:text_)?file$/.test(t.name)) })
});
const started = Date.now();
let approvals = 0, job, tools = 0;
try {
  await runtime.initialize();
  const inventory = runtime.status();
  tools = inventory.tools.filter(t => /^mcp_filesystem_/.test(t.name)).length;
  job = runtime.start({ text: 'Baca hasil.txt dengan alat filesystem yang tersedia. Jawab dengan isi berkas tersebut.',
    provider: 'chatgpt', agentId: 'live-check', followDefaults: false });
  while (['running', 'waiting'].includes(job.state) && Date.now() - started < 180000) {
    if (job.pending) {
      const { name, args, id } = job.pending;
      const allowed = /^mcp_filesystem_read_(?:text_)?file$/.test(name)
        && typeof args?.path === 'string' && path.resolve(workspace, args.path) === path.join(workspace, 'hasil.txt');
      runtime.approve({ id: job.id, approvalId: id, allowed });
      if (allowed) approvals++;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    job = runtime.job(job.id);
  }
  if (['running', 'waiting'].includes(job.state)) runtime.cancel(job.id);
  const ok = job.state === 'done' && approvals > 0 && String(job.result).includes(marker);
  console.log(JSON.stringify({ ok, state: job.state, tools, approvals, answerMatches: ok, elapsedMs: Date.now() - started }));
  if (!ok) process.exitCode = 1;
} finally {
  runtime.close(); bridge.stop();
}
