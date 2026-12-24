import test from 'node:test';
import assert from 'node:assert/strict';
import { humanaleSystemPrompt } from '../desktop/humanale-brain.mjs';
import { createNaraModelAdapter } from '../desktop/nara-model-adapter.mjs';

test('NARA planning uses structured guidance instead of ordinary chat guidance', async () => {
  const chat = humanaleSystemPrompt('hello', 'Percakapan biasa.');
  const planning = humanaleSystemPrompt('hello', 'Percakapan biasa.', null, 'nara-planning');
  assert.match(chat, /Percakapan biasa/);
  assert.doesNotMatch(planning, /Percakapan biasa/);
  assert.match(planning, /permintaan alat sebagai JSON/);
  let request;
  const adapter = createNaraModelAdapter({ bridges: { chatgpt: { ask: async value => {
    request = value; return { text: '{"content":"selesai"}' };
  } } } });
  await adapter({ provider: 'chatgpt', messages: [{ role: 'user', content: 'hello' }], tools: [] });
  assert.equal(request.purpose, 'nara-planning');
});
