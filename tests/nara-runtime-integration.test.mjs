import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createNaraConversationRuntime } from '../desktop/nara-conversation-runtime.mjs';
import { createNaraModelAdapter } from '../desktop/nara-model-adapter.mjs';

const fixture = fileURLToPath(new URL('./fixtures/nara-mcp-fixture.mjs', import.meta.url));
const call = (name, args) => ({ tool_calls: [{ id: 'call-1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
async function waitFor(runtime, id, predicate) {
  const until = Date.now() + 5000;
  do {
    const job = runtime.job(id);
    if (predicate(job)) return job;
    await new Promise(resolve => setTimeout(resolve, 10));
  } while (Date.now() < until);
  assert.fail('Job did not reach expected state: ' + JSON.stringify(runtime.job(id)));
}
const terminal = job => ['done', 'error', 'cancelled'].includes(job.state);
const server = id => ({ id, command: process.execPath, args: [fixture], enabled: true, timeoutMs: 5000 });

test('MCP tools execute after approval and active jobs retain their server across reload', async t => {
  let turn = 0, last;
  const runtime = createNaraConversationRuntime({
    mcpServers: [server('old')],
    provider: async request => { last = request; return ++turn === 1 ? call('mcp_old_echo', { text: 'hello' }) : { content: 'done' }; }
  });
  t.after(() => runtime.close());
  await runtime.initialize();
  assert.equal(runtime.status().plugins[0].state, 'ready');
  const job = runtime.start({ text: 'Echo' });
  const waiting = await waitFor(runtime, job.id, x => x.state === 'waiting');
  await runtime.reloadMcp([server('new')]);
  assert.ok(runtime.status().tools.some(x => x.name === 'mcp_new_echo'));
  runtime.approve({ id: job.id, approvalId: waiting.pending.id, allowed: true });
  const result = await waitFor(runtime, job.id, terminal);
  assert.equal(result.state, 'done', result.error);
  assert.ok(JSON.stringify(last.messages).includes('hello'));
});

test('configured agents use selected skills and plugins with the configured model', async t => {
  let turn = 0, request;
  const modelStore = { list: async () => ({
    models: [{ id: 'm', provider: 'openai', modelId: 'test-model', capabilities: { tools: true }, limits: { maxCalls: 4 } }],
    agents: [{ id: 'a', instruction: 'Use project tools', modelId: 'm', tools: [], skills: [], plugins: ['demo'], limits: {} }],
    defaults: { modelId: 'm', agentId: 'a' }
  }) };
  const runtime = createNaraConversationRuntime({ modelStore,
    plugins: [{ id: 'demo', tools: [{ name: 'hello', parameters: { type: 'object' }, approval: false, run: async () => ({ text: 'hello' }) }] }],
    provider: async input => { request = input; return ++turn === 1 ? call('plugin_demo_hello', {}) : { content: 'done' }; }
  });
  t.after(() => runtime.close());
  const result = await waitFor(runtime, runtime.start({ text: 'Hi', provider: 'chatgpt' , agentId: 'a' }).id, terminal);
  assert.equal(result.state, 'done', result.error);
  assert.equal(request.provider, 'openai');
  assert.equal(request.model, 'test-model');
  assert.deepEqual(request.tools.map(x => x.name), ['plugin_demo_hello']);
  assert.ok(JSON.stringify(request.messages).includes('Use project tools'));
  assert.ok(JSON.stringify(request.messages).includes('hello'));
});

test('default selection respects provider and followDefaults', async t => {
  const requests = [];
  const modelStore = { list: async () => ({ models: [{ id: 'm', provider: 'openai', modelId: 'selected' }],
    agents: [{ id: 'a', instruction: 'Default', modelId: 'm', tools: [], skills: [], plugins: [] }], defaults: { modelId: 'm', agentId: 'a' } }) };
  const runtime = createNaraConversationRuntime({ modelStore, provider: async input => { requests.push(input); return { content: 'ok' }; } });
  t.after(() => runtime.close());
  for (const options of [{ provider: 'openai-api' }, { provider: 'chatgpt' }, { provider: 'openai', followDefaults: false }]) {
    assert.equal((await waitFor(runtime, runtime.start({ text: 'Hi', ...options }).id, terminal)).state, 'done');
  }
  assert.equal(requests[0].model, 'selected');
  assert.equal(requests[1].model, undefined);
  assert.equal(requests[2].model, undefined);
});

test('cancel while awaiting approval prevents the tool from running', async t => {
  let called = false;
  const runtime = createNaraConversationRuntime({ provider: async () => call('desktop_action', {}),
    desktopTools: [{ name: 'desktop_action', parameters: { type: 'object' }, approval: true, run: async () => { called = true; } }] });
  t.after(() => runtime.close());
  const job = runtime.start({ text: 'Action' });
  const waiting = await waitFor(runtime, job.id, x => x.state === 'waiting');
  assert.equal(runtime.cancel(job.id).state, 'cancelled');
  assert.throws(() => runtime.approve({ id: job.id, approvalId: waiting.pending.id, allowed: true }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(called, false);
});

test('adapter forwards model choice and includes agent instructions', async () => {
  let request;
  const ask = createNaraModelAdapter({ bridges: { openai: { ask: async value => {
    request = value; return { text: '{"content":"ok"}' };
  } }, chatgpt: { ask: async () => ({ text: '{"content":"ok"}' }) } } });
  await ask({ provider: 'openai', modelConfig: { modelId: 'test-model', limits: { maxOutputTokens: 100 } },
    messages: [{ role: 'system', content: 'Agent instructions' }, { role: 'user', content: 'Hi' }] });
  assert.equal(request.modelId, 'test-model');
  assert.equal(request.maxOutputTokens, 100);
  assert.ok(request.message.includes('Agent instructions'));
  await assert.rejects(ask({ provider: 'chatgpt', model: 'unsupported' }), /tidak mendukung/);
  await assert.rejects(ask({ provider: 'openai', messages: [{ role: 'system', content: 'x'.repeat(4000) }] }), /melebihi batas/);
});

test('the project verify skill runs a registered script after approval', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'humanale-skill-fixture-'));
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "console.log(12345)"' } }));
  let turn = 0, request;
  const runtime = createNaraConversationRuntime({ workspaceRoot: root,
    provider: async value => { request = value; return ++turn === 1 ? call('skill_project_verify', {}) : { content: 'done' }; } });
  t.after(async () => {
    runtime.close();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('humanale-skill-fixture-'));
    await fs.rm(root, { recursive: true, force: true });
  });
  const job = runtime.start({ text: 'Verify fixture' });
  const waiting = await waitFor(runtime, job.id, x => x.state === 'waiting');
  runtime.approve({ id: job.id, approvalId: waiting.pending.id, allowed: true });
  const result = await waitFor(runtime, job.id, terminal);
  assert.equal(result.state, 'done', result.error);
  assert.ok(JSON.stringify(request.messages).includes('12345'));
});
