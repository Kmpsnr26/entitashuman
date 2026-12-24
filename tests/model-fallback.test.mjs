import test from 'node:test';
import assert from 'node:assert/strict';
import { runWithModelFallback, createNaraFallbackProvider } from '../desktop/model-fallback.mjs';

const primary = { id: 'primary', provider: 'openai', modelId: 'one', fallbackModelId: 'backup' };
const backup = { id: 'backup', provider: 'gemini', modelId: 'two', capabilities: { tools: false } };
const modelStore = { list: async () => ({ models: [primary, backup] }) };

test('a configured fallback is tried once when the primary request fails', async () => {
  const calls = [];
  const result = await runWithModelFallback({ model: primary, modelStore, invoke: async model => {
    calls.push(model.id);
    if (model.id === 'primary') throw new Error('offline');
    return 'answer';
  }});
  assert.deepEqual(calls, ['primary', 'backup']);
  assert.equal(result.result, 'answer');
  assert.equal(result.fallback.id, 'backup');
});

test('fallback is not attempted after a tool result or cancellation', async () => {
  for (const options of [{ messages: [{ role: 'tool' }] }, { signal: AbortSignal.abort() }]) {
    let calls = 0;
    await assert.rejects(runWithModelFallback({ model: primary, modelStore, ...options,
      invoke: async () => { calls++; throw new Error('offline'); } }), /offline/);
    assert.equal(calls, 1);
  }
});

test('NARA fallback supplies the alternate model and its capabilities', async () => {
  const calls = [];
  const provider = createNaraFallbackProvider(async request => {
    calls.push(request);
    if (request.provider === 'openai') throw new Error('offline');
    return { content: 'answer' };
  }, modelStore);
  const result = await provider({ provider: 'openai', modelConfig: primary, messages: [], tools: [{ name: 'read' }] });
  assert.equal(result.fallbackModel.id, 'backup');
  assert.equal(calls[1].provider, 'gemini');
  assert.deepEqual(calls[1].tools, []);
});
