import test from 'node:test';
import assert from 'node:assert/strict';
import { createNaraConversationUI } from '../public/nara-conversation-ui.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.value = ''; }
  append(...elements) { this.children.push(...elements); }
  before() {}
  replaceChildren(...elements) { this.children = elements; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, listener) { (this.listeners[name] ||= []).push(listener); }
  querySelectorAll() { return []; }
  async click() { for (const listener of this.listeners.click || []) await listener(); }
}
function fakeDocument() {
  const elements = [];
  return {
    elements,
    createElement(tag) { const el = new Element(tag); elements.push(el); return el; },
    querySelector(selector) { return ['#chatDialog', '#chatForm'].includes(selector) ? new Element(selector) : null; }
  };
}

test('conversation forwards model selection and cancels the running job', async () => {
  const root = fakeDocument();
  let request, cancelled, state = 'running', clicked;
  const bridge = {
    status: async () => ({ available: true }),
    run: async value => { request = value; return { id: 'job', state }; },
    job: async id => ({ id, state }),
    approve: async () => ({}),
    cancel: async id => { cancelled = id; state = 'cancelled'; return { id, state }; }
  };
  const ui = createNaraConversationUI({ bridge, root, storage: null });
  await ui.ready;
  const cancelButton = root.elements.find(el => el.tag === 'button' && el.textContent === 'Batalkan tugas');
  assert.equal(cancelButton.hidden, true);
  const running = ui.run({ text: 'Work', provider: 'openai', modelId: 'm', agentId: 'a', followDefaults: false }, () => {
    if (!clicked) { assert.equal(cancelButton.hidden, false); clicked = cancelButton.click(); }
  });
  await assert.rejects(running, /dibatalkan/);
  await clicked;
  assert.equal(cancelled, 'job');
  assert.equal(request.modelId, 'm');
  assert.equal(request.agentId, 'a');
  assert.equal(request.followDefaults, false);
  assert.equal(cancelButton.hidden, true);
});

test('a conversation retries availability after the initial workspace state changes', async () => {
  const root = fakeDocument();
  let checks = 0;
  const ui = createNaraConversationUI({ root, storage: null, bridge: {
    status: async () => ({ available: ++checks > 1, error: 'Belum tersedia.' }),
    run: async () => ({ id: 'job', state: 'done', result: 'selesai' }),
    job: async () => ({}), approve: async () => ({})
  } });
  await ui.ready;
  assert.equal(await ui.run({ text: 'Halo' }), 'selesai');
  assert.equal(checks, 2);
});
