import test from 'node:test';
import assert from 'node:assert/strict';
import { createModelAgentManager } from '../public/model-agent-manager.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; }
  append(...children) { this.children.push(...children); }
  prepend(...children) { this.children.unshift(...children); }
  replaceChildren(...children) { this.children = children; }
  before() {}
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  setAttribute(name, value) { this[name] = value; }
  dispatch(type) { for (const listener of this.listeners[type] || []) listener(); }
}

test('opening the model panel retries a previously unavailable workspace', async () => {
  const form = new Element('form');
  const root = { createElement: tag => new Element(tag), querySelector: () => form };
  let calls = 0;
  const bridge = {
    list: async () => ++calls === 1 ? { error: 'Data belum tersedia.' } : {
      models: [{ id: 'm', provider: 'openai', modelId: 'example' }], agents: [], defaults: { modelId: 'm' }
    },
    saveModel() {}, saveAgent() {}, setDefault() {}
  };
  const manager = createModelAgentManager({ bridge, root });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  manager.panel.open = true;
  manager.panel.dispatch('toggle');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(manager.getSelection().modelId, 'm');
});
