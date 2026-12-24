import test from 'node:test';
import assert from 'node:assert/strict';
import { createNvidiaViaOpenCode } from '../desktop/nvidia-opencode.mjs';

test('NVIDIA models use the OpenCode provider prefix', async () => {
  const calls = [];
  const bridge = createNvidiaViaOpenCode({ status: async () => ({ configured: true }), ask: async value => { calls.push(value); return 'ok'; } });
  assert.equal((await bridge.status()).via, 'opencode');
  await bridge.ask({ message: 'hello', modelId: 'meta/example' });
  await bridge.ask({ message: 'hello', modelId: 'nvidia/meta/example' });
  assert.deepEqual(calls.map(x => x.modelId), ['nvidia/meta/example', 'nvidia/meta/example']);
  await assert.rejects(bridge.ask({ message: 'hello' }), /Pilih model NVIDIA/);
});
