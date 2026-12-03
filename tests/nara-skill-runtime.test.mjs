import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createNaraSkillRuntime } from '../desktop/nara-skill-runtime.mjs';
import { createOrchestrator } from '../nara-core/brain/orchestrator.js';
import { createNaraAgentCoordinator } from '../desktop/nara-agent-coordinator.mjs';

function bridge(id, response = 'hasil uji') {
  const calls = [];
  return {
    calls,
    async ask(value) {
      calls.push(value);
      if (response instanceof Error) throw response;
      return { provider: id, text: response, model: id === 'alecore-local' ? 'qwen3.5:2b' : undefined };
    },
    async status() {
      return { configured: true, authenticated: true, verified: true, busy: false };
    }
  };
}

function createRuntime(options = {}) {
  const bridges = {
    'alecore-local': bridge('alecore-local', 'jawaban lokal'),
    chatgpt: bridge('chatgpt', 'jawaban ChatGPT'),
    copilot: bridge('copilot', 'jawaban Copilot'),
    ...(options.bridges || {})
  };
  return {
    bridges,
    runtime: createNaraSkillRuntime({
      bridges,
      agentHub: options.agentHub,
      agentCoordinator: options.agentCoordinator,
      nara: options.nara
    })
  };
}

test('desktop skill runtime registers real local inference handlers and records successful execution', async () => {
  const events = [];
  const nara = { dispatch: (event, payload, metadata) => events.push({ event, payload, metadata }) };
  const { bridges, runtime } = createRuntime({ nara });

  const result = await runtime.execute({
    skillId: 'reasoning',
    input: { message: 'Jelaskan cara kerja fallback lokal dan cloud.' }
  });

  assert.equal(result.ok, true);
  assert.equal(result.execution.status, 'COMPLETED');
  assert.equal(result.output.provider, 'alecore-local');
  assert.equal(result.output.text, 'jawaban lokal');
  assert.equal(bridges['alecore-local'].calls.length, 1);
  assert.match(bridges['alecore-local'].calls[0].message, /fallback lokal dan cloud/);
  assert.ok(events.some(item => item.event === 'skill.execution.start'));
  assert.ok(events.some(item => item.event === 'skill.execution.complete'));
});

test('planning and bug-analysis skills use the local bridge with purpose-specific prompts', async () => {
  const { bridges, runtime } = createRuntime();

  const plan = await runtime.execute({ skillId: 'planner', input: { message: 'Bangun urutan validasi Android.' } });
  const bug = await runtime.execute({ skillId: 'bug-hunter', input: { message: 'Aplikasi berhenti saat startup.' } });

  assert.equal(plan.ok, true);
  assert.equal(bug.ok, true);
  assert.equal(bridges['alecore-local'].calls.length, 2);
  assert.match(bridges['alecore-local'].calls[0].message, /Susun rencana/);
  assert.match(bridges['alecore-local'].calls[1].message, /Analisis gejala/);
});

test('ChatGPT and Copilot skills are blocked before any provider call without per-message cloud consent', async () => {
  const { bridges, runtime } = createRuntime();

  const chatgpt = await runtime.execute({
    skillId: 'chatgpt',
    input: { message: 'Tinjau rancangan ini.' },
    allowCloud: false
  });
  const copilot = await runtime.execute({
    skillId: 'copilot',
    input: { message: 'Periksa rancangan ini.' },
    allowCloud: false
  });

  assert.equal(chatgpt.ok, false);
  assert.equal(chatgpt.execution.status, 'BLOCKED');
  assert.equal(chatgpt.execution.reason, 'DECISION_NOT_ALLOWED');
  assert.equal(copilot.execution.status, 'BLOCKED');
  assert.equal(copilot.execution.reason, 'DECISION_NOT_ALLOWED');
  assert.equal(bridges.chatgpt.calls.length, 0);
  assert.equal(bridges.copilot.calls.length, 0);
});

test('ChatGPT and Copilot skills call their authenticated runtime bridges only after consent', async () => {
  const { bridges, runtime } = createRuntime();

  const chatgpt = await runtime.execute({
    skillId: 'chatgpt',
    input: { message: 'Berikan review arsitektur.' },
    allowCloud: true
  });
  const copilot = await runtime.execute({
    skillId: 'copilot',
    input: { message: 'Berikan review implementasi.' },
    allowCloud: true
  });

  assert.equal(chatgpt.ok, true);
  assert.equal(chatgpt.output.provider, 'chatgpt');
  assert.equal(copilot.ok, true);
  assert.equal(copilot.output.provider, 'copilot');
  assert.equal(bridges.chatgpt.calls.length, 1);
  assert.equal(bridges.copilot.calls.length, 1);
});

test('Agent skill runs through NARA Goal/Autopilot coordinator after consent and executor readiness', async () => {
  let runRequest = null;
  let runCalled = false;
  const agentHub = {
    async projectRootReady() { return true; },
    async availableStructuredExecutors() { return ['codex', 'github-copilot']; }
  };
  const agentCoordinator = {
    canRun() { return true; },
    async run(value) {
      runCalled = true;
      runRequest = value;
      return {
        text: 'Laporan analisis terverifikasi.',
        stages: [
          { role: 'planner', agent: 'codex', text: 'Rencana.' },
          { role: 'worker', agent: 'github-copilot', text: 'Analisis.' },
          { role: 'reviewer', agent: 'codex', text: 'Review.' }
        ],
        nara: { goalStatus: 'complete', goalId: 'goal-1', taskId: 'task-1' }
      };
    }
  };
  const { runtime } = createRuntime({ agentHub, agentCoordinator });

  const result = await runtime.execute({
    skillId: 'agents',
    input: { message: 'Audit alur provider.' },
    allowCloud: true
  });

  assert.equal(result.ok, true);
  assert.equal(runCalled, true);
  assert.equal(result.output.provider, 'specialist-agents');
  assert.equal(runRequest.id, 'humanale-orchestrator');
  assert.equal(runRequest.mode, 'analyze');
  assert.equal(runRequest.mode, 'analyze');
  assert.deepEqual(result.output.stages.map(item => item.role), ['planner', 'worker', 'reviewer']);
});

test('Agent skill refuses unavailable executors, checkout or active NARA tasks without invoking the coordinator', async () => {
  let runCalled = false;
  const coordinator = { canRun: () => true, async run() { runCalled = true; } };
  const baseHub = {
    async projectRootReady() { return true; },
    async availableStructuredExecutors() { return ['codex']; }
  };
  const single = createRuntime({ agentHub: baseHub, agentCoordinator: coordinator });
  const singleResult = await single.runtime.execute({
    skillId: 'agents', input: { message: 'Audit Agent Hub.' }, allowCloud: true
  });
  assert.equal(singleResult.ok, false);
  assert.equal(singleResult.execution.status, 'FAILED');
  assert.equal(runCalled, false);

  const noCheckout = createRuntime({
    agentHub: {
      async projectRootReady() { return false; },
      async availableStructuredExecutors() { return ['codex', 'github-copilot']; }
    },
    agentCoordinator: coordinator
  });
  const noCheckoutResult = await noCheckout.runtime.execute({
    skillId: 'agents', input: { message: 'Audit Agent Hub.' }, allowCloud: true
  });
  assert.equal(noCheckoutResult.ok, false);
  assert.equal(runCalled, false);

  const busy = createRuntime({
    agentHub: {
      async projectRootReady() { return true; },
      async availableStructuredExecutors() { return ['codex', 'github-copilot']; }
    },
    agentCoordinator: { canRun: () => false, async run() { runCalled = true; } }
  });
  const busyResult = await busy.runtime.execute({
    skillId: 'agents', input: { message: 'Audit Agent Hub.' }, allowCloud: true
  });
  assert.equal(busyResult.ok, false);
  assert.equal(runCalled, false);
});

test('Skill catalog distinguishes executable runtime handlers from unintegrated definitions', () => {
  const { runtime } = createRuntime();
  const snapshot = runtime.snapshot();
  const byId = Object.fromEntries(snapshot.skills.map(item => [item.id, item]));

  assert.equal(snapshot.mode, 'desktop-runtime');
  assert.equal(byId.reasoning.executable, true);
  assert.equal(byId.copilot.executable, true);
  assert.equal(byId.chatgpt.executable, true);
  assert.equal(byId.memory.executable, false);
  assert.equal(byId.memory.runtimeState, 'not-integrated');
  assert.equal(snapshot.catalog.executable, 6);
  assert.equal(snapshot.executor.handlers.find(item => item.id === 'agents').timeoutMs, 31 * 60 * 1000);
});

test('provider failures and unknown skills cannot be reported as completed', async () => {
  const { runtime } = createRuntime({
    bridges: { chatgpt: bridge('chatgpt', new Error('unauthorized')) }
  });

  const providerFailure = await runtime.execute({
    skillId: 'chatgpt',
    input: { message: 'Uji koneksi.' },
    allowCloud: true
  });
  const unknown = await runtime.execute({
    skillId: 'not-implemented',
    input: { message: 'Jalankan skill yang belum terdaftar.' }
  });

  assert.equal(providerFailure.ok, false);
  assert.equal(providerFailure.execution.status, 'FAILED');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.execution.status, 'BLOCKED');
});

test('desktop preload exposes skill execution and IPC keeps Owner authorization on the main process', async () => {
  const preload = await readFile(new URL('../desktop/preload.cjs', import.meta.url), 'utf8');
  const main = await readFile(new URL('../desktop/main.cjs', import.meta.url), 'utf8');

  assert.match(preload, /naraSkillRun:payload=>ipcRenderer\.invoke\('dudidam:nara-skill-run',payload\)/);
  const start = main.indexOf("ipcMain.handle('dudidam:nara-skill-run'");
  assert.notEqual(start, -1);
  const next = main.indexOf("\n  ipcMain.handle(", start + 1);
  const handler = main.slice(start, next < 0 ? main.length : next);
  assert.match(handler, /if\(!ownerTrusted\(e\)\)/);
  assert.match(handler, /naraSkillRuntime\.execute/);
  assert.match(handler, /allowCloud:value\?\.allowCloud===true/);
  assert.match(handler, /validateMemoryContext\(value\?\.input\?\.memoryContext,\{allowedTargets:value\?\.skillId==='agents'\?\['planner','agent'\]:\['reasoner'\]\}\)/);
});

test('Agent Hub readiness requires authenticated Copilot and verified Cursor/Claude sessions', async () => {
  const source = await readFile(new URL('../desktop/agent-hub.mjs', import.meta.url), 'utf8');
  assert.match(source, /export function copilotRuntimeReady\(status=\{\}\)/);
  assert.match(source, /status\?\.installed===true/);
  assert.match(source, /status\?\.authenticated===true\|\|status\?\.verified===true/);
  assert.match(source, /copilotStatus=async\(\)=>null/);
  assert.match(source, /const copilotReady=copilotRuntimeReady\(copilotAuth\)/);
  assert.match(source, /if\(!this\.verifiedExecutors\.has\(id\)\)continue/);
  assert.match(source, /this\.verifiedExecutors\.add\(id\)/);
});

test('agent runtime uses the NARA coordinator rather than bypassing Goal and Autopilot', async () => {
  const source = await readFile(new URL('../desktop/nara-skill-runtime.mjs', import.meta.url), 'utf8');
  assert.match(source, /agentCoordinator\.run\(/);
  assert.match(source, /agentCoordinator\.canRun\(\)/);
  assert.doesNotMatch(source, /await agentHub\.run\(/);
  assert.match(source, /timeoutMs: 31 \* 60 \* 1000/);
});


test('Agent skill completes through the real NARA Goal, Task, Autopilot and evidence lifecycle', async () => {
  const nara = createOrchestrator();
  nara.start();
  const calls = [];
  const agentHub = {
    async projectRootReady() { return true; },
    async availableStructuredExecutors() { return ['codex', 'github-copilot']; },
    async run(value) {
      calls.push(value);
      return {
        id: value.id,
        name: 'Structured test agents',
        mode: value.mode,
        text: 'Pipeline analisis selesai dan direview.',
        stages: [
          { role: 'planner', agent: 'codex', text: 'Rencana tersusun.' },
          { role: 'worker', agent: 'github-copilot', text: 'Analisis selesai.' },
          { role: 'reviewer', agent: 'codex', text: 'Review selesai.' }
        ]
      };
    }
  };
  const coordinator = createNaraAgentCoordinator({ nara, agentHub }).bind();
  const { runtime } = createRuntime({ nara, agentHub, agentCoordinator: coordinator });

  try {
    const result = await runtime.execute({
      skillId: 'agents',
      input: { message: 'Verifikasi alur NARA Skill Runtime.' },
      allowCloud: true
    });

    assert.equal(result.ok, true);
    assert.equal(result.execution.status, 'COMPLETED');
    assert.equal(result.output.provider, 'specialist-agents');
    assert.equal(result.output.nara.goalStatus, 'complete');
    assert.match(result.output.nara.goalId, /^agent-goal-analyze-/);
    assert.match(result.output.nara.taskId, /^agent-task-analyze-/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].mode, 'analyze');

    const snapshot = nara.snapshot();
    const goal = snapshot.engine.goals.goals.find(item => item.id === result.output.nara.goalId);
    const task = snapshot.engine.autopilot.scheduler.tasks.find(item => item.id === result.output.nara.taskId);
    assert.equal(goal?.status, 'complete');
    assert.equal(task?.status, 'complete');
    assert.equal(coordinator.snapshot().pending, 0);
  } finally {
    nara.stop();
  }
});


test('Agent skill refuses missing or non-independent Planner/Worker/Reviewer evidence', async () => {
  const baseHub = {
    async projectRootReady() { return true; },
    async availableStructuredExecutors() { return ['codex', 'github-copilot']; }
  };
  const invalidResults = [
    {
      text: 'Pipeline mengembalikan teks tetapi tidak ada jejak tahap.'
    },
    {
      text: 'Reviewer menggunakan executor yang sama dengan Worker.',
      stages: [
        { role: 'planner', agent: 'codex', text: 'Rencana.' },
        { role: 'worker', agent: 'github-copilot', text: 'Analisis.' },
        { role: 'reviewer', agent: 'github-copilot', text: 'Review.' }
      ]
    },
    {
      text: 'Reviewer kosong.',
      stages: [
        { role: 'planner', agent: 'codex', text: 'Rencana.' },
        { role: 'worker', agent: 'github-copilot', text: 'Analisis.' },
        { role: 'reviewer', agent: 'codex', text: '   ' }
      ]
    }
  ];

  for (const invalidResult of invalidResults) {
    const agentCoordinator = {
      canRun() { return true; },
      async run() { return invalidResult; }
    };
    const { runtime } = createRuntime({
      agentHub: baseHub,
      agentCoordinator
    });
    const result = await runtime.execute({
      skillId: 'agents',
      input: { message: 'Periksa bukti kolaborasi.' },
      allowCloud: true
    });
    assert.equal(result.ok, false);
    assert.equal(result.execution.status, 'FAILED');
    assert.equal(result.execution.reason, 'HANDLER_ERROR');
  }
});
