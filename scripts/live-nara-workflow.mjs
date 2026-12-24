import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// This opt-in check sends a small, non-personal prompt to the configured model.
if (!process.argv.includes('--live')) {
  console.error('Jalankan dengan --live untuk menguji model secara langsung.');
  process.exit(2);
}

const rootIndex = process.argv.indexOf('--app-root');
const appRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1] || '') : path.resolve(import.meta.dirname, '..');
const load = file => import(pathToFileURL(path.join(appRoot, 'desktop', file)).href);
const [{ ChatGPTBridge }, { createNaraModelAdapter }, { createNaraConversationRuntime }] = await Promise.all([
  load('bridge.mjs'), load('nara-model-adapter.mjs'), load('nara-conversation-runtime.mjs')
]);

const workspace = await mkdtemp(path.join(tmpdir(), 'humanale-live-workflow-'));
const expected = 'HUMANALE-LIVE-OK';
const bridge = new ChatGPTBridge();
const runtime = createNaraConversationRuntime({
  workspaceRoot: workspace,
  provider: createNaraModelAdapter({ bridges: { chatgpt: bridge } }),
  modelStore: { list: async () => ({
    models: [], defaults: {},
    agents: [{ id: 'live-check', instruction: 'Gunakan hanya alat yang disediakan.',
      tools: ['project_write'], skills: [], plugins: [], limits: { maxCalls: 4, timeoutMs: 120000 } }]
  }) }
});
const started = Date.now();
let approvals = 0;
try {
  const initial = runtime.start({
    text: 'Gunakan project_write untuk membuat hasil.txt dengan isi tepat ' + expected + '. Setelah berhasil, jawab selesai.',
    provider: 'chatgpt', agentId: 'live-check', followDefaults: false
  });
  let job = initial;
  while (['running', 'waiting'].includes(job.state) && Date.now() - started < 180000) {
    if (job.pending) {
      const { name, args, id } = job.pending;
      const allowed = name === 'project_write' && args?.path === 'hasil.txt' && args?.content === expected && !args?.overwrite;
      runtime.approve({ id: job.id, approvalId: id, allowed });
      if (allowed) approvals++;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    job = runtime.job(job.id);
  }
  if (['running', 'waiting'].includes(job.state)) runtime.cancel(job.id);
  const actual = await readFile(path.join(workspace, 'hasil.txt'), 'utf8').catch(() => null);
  const ok = job.state === 'done' && approvals === 1 && actual === expected;
  console.log(JSON.stringify({ ok, state: job.state, approvals, fileMatches: actual === expected, elapsedMs: Date.now() - started }));
  if (!ok) process.exitCode = 1;
} finally {
  runtime.close();
  bridge.stop();
}
