import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWorkspaceSelection } from '../public/model-agent-manager.js';

const state = {
  models: [{ id: 'one', provider: 'openai' }, { id: 'two', provider: 'nvidia' }],
  agents: [{ id: 'agent', modelId: 'two' }, { id: 'plain', modelId: '' }],
  defaults: { modelId: 'one', agentId: 'agent' }
};
test('effective agent model takes precedence and provider matches it', () => {
  assert.deepEqual(resolveWorkspaceSelection(state, { modelId: null, agentId: null }),
    { modelId: 'two', agentId: 'agent', provider: 'nvidia', followDefaults: false });
  assert.deepEqual(resolveWorkspaceSelection(state, { modelId: null, agentId: null }, { effective: false }),
    { modelId: 'one', agentId: 'agent' });
});
test('empty session selections do not fall back to saved defaults', () => {
  assert.deepEqual(resolveWorkspaceSelection(state, { modelId: '', agentId: '' }),
    { modelId: '', agentId: '', provider: '', followDefaults: false });
  assert.deepEqual(resolveWorkspaceSelection(state, { modelId: 'one', agentId: 'plain' }),
    { modelId: 'one', agentId: 'plain', provider: 'openai', followDefaults: false });
});
test('removed items do not produce stale selections', () => {
  assert.deepEqual(resolveWorkspaceSelection(state, { modelId: 'gone', agentId: 'gone' }),
    { modelId: '', agentId: '', provider: '', followDefaults: false });
});
