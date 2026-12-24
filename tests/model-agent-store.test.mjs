import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createModelAgentStore } from '../desktop/model-agent-store.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'humanale-model-agent-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'data', 'workspace.json');
  return { filePath, store: createModelAgentStore({ filePath }) };
}
const model = { provider: 'OpenAI', modelId: 'example-model', label: 'Contoh', contextWindow: 64000,
  capabilities: { streaming: true, tools: true, vision: false }, limits: { maxOutputTokens: 2048 } };
const agent = { name: 'Asisten', instruction: 'Bantu menjawab pertanyaan.', tools: ['project_list', 'project_list'],
  skills: ['writing'], plugins: [], limits: { maxCalls: 5 } };

test('metadata and selection persist across instances and only known fields are saved', async t => {
  const { store, filePath } = await fixture(t);
  assert.deepEqual(await store.list(), { version: 1, models: [], agents: [], mcpServers: [], defaults: { modelId: '', agentId: '' } });
  const savedModel = await store.saveModel({ ...model, unrelated: 'ignored' });
  assert.equal(savedModel.provider, 'openai');
  assert.equal(savedModel.contextWindow, 64000);
  assert.equal(savedModel.capabilities.streaming, true);
  assert.equal('unrelated' in savedModel, false);
  const savedAgent = await store.saveAgent({ ...agent, modelId: savedModel.id });
  assert.deepEqual(savedAgent.tools, ['project_list']);
  await store.setDefault({ modelId: savedModel.id, agentId: savedAgent.id });
  const reopened = await createModelAgentStore({ filePath }).list();
  assert.deepEqual(reopened.defaults, { modelId: savedModel.id, agentId: savedAgent.id });
  assert.deepEqual(reopened.agents, [savedAgent]);
  reopened.models[0].label = 'changed outside store';
  assert.equal((await store.list()).models[0].label, 'Contoh');
});

test('edits, references and deletion update defaults predictably', async t => {
  const { store } = await fixture(t);
  const savedModel = await store.saveModel(model);
  const savedAgent = await store.saveAgent({ ...agent, modelId: savedModel.id });
  await store.setDefault({ modelId: savedModel.id, agentId: savedAgent.id });
  await assert.rejects(store.deleteModel(savedModel.id), /masih dipakai/);
  await store.saveModel({ ...savedModel, label: 'Baru' });
  await store.saveAgent({ ...savedAgent, modelId: '' });
  await store.deleteModel(savedModel.id);
  assert.deepEqual((await store.list()).defaults, { modelId: '', agentId: savedAgent.id });
  await store.deleteAgent(savedAgent.id);
  assert.deepEqual((await store.list()).defaults, { modelId: '', agentId: '' });
});

test('invalid data is rejected without losing existing state', async t => {
  const { store } = await fixture(t);
  const savedModel = await store.saveModel(model);
  await assert.rejects(store.saveModel({ ...model, id: 'missing' }), /tidak ditemukan/);
  await assert.rejects(store.saveModel({ ...model, contextWindow: -1 }), /bilangan bulat/);
  await assert.rejects(store.saveAgent({ ...agent, modelId: 'missing' }), /tidak ditemukan/);
  await assert.rejects(store.setDefault({ modelId: savedModel.id, agentId: 'missing' }), /tidak ditemukan/);
  assert.deepEqual((await store.list()).defaults, { modelId: '', agentId: '' });
  assert.equal((await store.list()).models.length, 1);
});

test('concurrent writes are serialized and a corrupt file is preserved', async t => {
  const { store, filePath } = await fixture(t);
  await Promise.all(Array.from({ length: 8 }, (_, i) => store.saveModel({ ...model, modelId: 'model-' + i })));
  assert.equal((await store.list()).models.length, 8);
  await writeFile(filePath, '{broken', 'utf8');
  await assert.rejects(store.saveModel(model));
  assert.equal(await readFile(filePath, 'utf8'), '{broken');
});

test('MCP configuration supports upsert, deletion and older workspace files', async t => {
  const { store, filePath } = await fixture(t);
  await store.saveModel(model);
  const legacy = JSON.parse(await readFile(filePath, 'utf8'));
  delete legacy.mcpServers;
  await writeFile(filePath, JSON.stringify(legacy), 'utf8');
  assert.deepEqual((await store.list()).mcpServers, []);
  const saved = await store.saveMcpServer({ id: 'workspace-tools', command: 'node', args: ['entry file.mjs', '--mode', 'local'], cwd: 'C:/Project Files', enabled: true, unrelated: 'ignored' });
  assert.deepEqual(saved, { id: 'workspace-tools', command: 'node', args: ['entry file.mjs', '--mode', 'local'], cwd: 'C:/Project Files', enabled: true, timeoutMs: 30000 });
  await store.saveMcpServer({ ...saved, enabled: false, timeoutMs: 5000 });
  assert.equal((await store.list()).mcpServers[0].enabled, false);
  await assert.rejects(store.saveMcpServer({ ...saved, id: 'Bad ID' }), /ID MCP/);
  await assert.rejects(store.saveMcpServer({ ...saved, args: [42] }), /Argumen MCP/);
  await store.deleteMcpServer(saved.id);
  assert.deepEqual((await store.list()).mcpServers, []);
});

test('model fallbacks require existing models and cannot form cycles or be deleted while referenced', async t => {
  const { store } = await fixture(t);
  const first = await store.saveModel({ ...model, modelId: 'first' });
  const second = await store.saveModel({ ...model, modelId: 'second' });
  const third = await store.saveModel({ ...model, modelId: 'third' });
  assert.equal(first.fallbackModelId, '');
  await assert.rejects(store.saveModel({ ...first, fallbackModelId: 'missing' }), /tidak ditemukan/);
  await assert.rejects(store.saveModel({ ...first, fallbackModelId: first.id }), /siklus/);
  await store.saveModel({ ...first, fallbackModelId: second.id });
  await store.saveModel({ ...second, fallbackModelId: third.id });
  await assert.rejects(store.saveModel({ ...third, fallbackModelId: first.id }), /siklus/);
  await assert.rejects(store.deleteModel(second.id), /dipakai sebagai cadangan/);
  await assert.rejects(store.deleteModel(third.id), /dipakai sebagai cadangan/);
  await store.saveModel({ ...first, fallbackModelId: '' });
  await store.deleteModel(second.id);
  await store.deleteModel(third.id);
  assert.equal((await store.list()).models.length, 1);
});
