import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { resolveWorkspaceChat } from '../desktop/workspace-chat-selection.mjs';
import { selectModel, outputTokenLimit, requestSignal } from '../desktop/model-selection.mjs';

const require = createRequire(import.meta.url);
const { readAppAsset } = require('../desktop/app-assets.cjs');

test('desktop assets load from application and avatar roots', async () => {
  const root = path.resolve('public');
  const avatarRoot = path.resolve('sites/humanale-hologram/dist');
  const page = await readAppAsset('humanale-app://app/?panel=chat', { root, avatarRoot });
  assert.match(page.type, /text\/html/);
  assert.match(page.body.toString(), /<html/i);
  const avatar = await readAppAsset('humanale-app://app/humanale/avatar.js', { root, avatarRoot });
  assert.match(avatar.type, /javascript/);
  assert.equal(await readAppAsset('humanale-app://app/missing.js', { root, avatarRoot }), null);
});

test('workspace chat resolves the selected agent model and explicit choices', () => {
  const settings = {
    models: [{ id: 'one', provider: 'openai', modelId: 'model-a' }, { id: 'two', provider: 'gemini', modelId: 'model-b' }],
    agents: [{ id: 'writer', modelId: 'two' }], defaults: { modelId: 'one', agentId: 'writer' }
  };
  assert.equal(resolveWorkspaceChat(settings).modelId, 'model-b');
  assert.equal(resolveWorkspaceChat(settings, { modelId: 'one' }).provider, 'openai');
  assert.equal(resolveWorkspaceChat(settings, { followDefaults: false }, 'copilot').provider, 'copilot');
  assert.throws(() => resolveWorkspaceChat(settings, { modelId: 'missing' }), /tidak ditemukan/);
});

test('model override retains the provider default when omitted', () => {
  assert.equal(selectModel({ modelId: ' model-b ' }, 'model-a'), 'model-b');
  assert.equal(selectModel({}, 'model-a'), 'model-a');
});

test('model output limits and cancellation are passed to requests', () => {
  assert.equal(outputTokenLimit({ maxOutputTokens: 512 }), 512);
  assert.equal(outputTokenLimit({}, 1200), 1200);
  assert.throws(() => outputTokenLimit({ maxOutputTokens: -1 }));
  const local = new AbortController(), external = new AbortController();
  const signal = requestSignal(local, { signal: external.signal });
  external.abort();
  assert.equal(signal.aborted, true);
});
