import test from 'node:test';
import assert from 'node:assert/strict';
import {assertLoadedPage, assertNativeEvidence, isTransientPageObservationError, waitFor, waitForPageObservation} from '../scripts/android/runtime-smoke.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const loaded = {origin: 'https://localhost', platform: 'android', ready: 'complete', avatar: true, prompt: true, chat: true, ownerGate: false, sendEnabled: true};
test('Android acceptance rejects a splash, desktop page and inaccessible composer', () => {
  assert.doesNotThrow(() => assertLoadedPage(loaded));
  for (const change of [{origin: 'http://localhost'}, {platform: 'web'}, {ready: 'loading'}, {avatar: false}, {prompt: false}, {chat: false}, {ownerGate: true}, {sendEnabled: false}]) {
    assert.throws(() => assertLoadedPage({...loaded, ...change}));
  }
});

test('startup observation receives remaining budget and cannot pass after its deadline', async () => {
  let observedBudget;
  await assert.rejects(waitFor(async remaining => {
    observedBudget = remaining;
    await delay(20);
    return 'loaded';
  }, value => value === 'loaded', 'startup', 10), /Timed out waiting for startup/);
  assert.ok(observedBudget > 0 && observedBudget <= 10);
  await assert.rejects(waitFor(async () => { throw new Error('CDP Runtime.evaluate timed out'); }, () => true, 'startup'), /CDP Runtime.evaluate timed out/);
});

test('Android page observation retries only transient navigation and CDP evaluation timeouts', () => {
  assert.equal(isTransientPageObservationError(new Error('CDP Runtime.evaluate timed out')), true);
  assert.equal(isTransientPageObservationError(new Error('Execution context was destroyed')), true);
  assert.equal(isTransientPageObservationError(new Error('Cannot find context with specified id')), true);
  assert.equal(isTransientPageObservationError(new Error('CDP connection failed')), false);
  assert.equal(isTransientPageObservationError(new Error('Target closed')), false);
});

test('WebView readiness retries bounded transient CDP observations and then accepts a fully loaded page', async () => {
  const budgets = [];
  let transientErrors = 0;
  let observations = 0;
  const result = await waitForPageObservation(async budget => {
    budgets.push(budget);
    observations++;
    if (observations <= 2) throw new Error('CDP Runtime.evaluate timed out');
    return loaded;
  }, state => {
    assertLoadedPage(state);
    return true;
  }, 'usable page', 2000, {
    evaluationSliceMs: 40,
    onTransientError: () => { transientErrors++; }
  });
  assert.deepEqual(result, loaded);
  assert.equal(observations, 3);
  assert.equal(transientErrors, 2);
  assert.ok(budgets.every(value => value > 0 && value <= 40));
});

test('WebView readiness fails on permanent CDP errors without retrying them', async () => {
  let observations = 0;
  await assert.rejects(waitForPageObservation(async budget => {
    observations++;
    assert.ok(budget > 0 && budget <= 25);
    throw new Error('CDP connection failed');
  }, () => true, 'usable page', 1000, {evaluationSliceMs: 25}), /CDP connection failed/);
  assert.equal(observations, 1);
});

test('WebView readiness retains a strict total deadline during repeated transient timeouts', async () => {
  let observations = 0;
  const startedAt = Date.now();
  await assert.rejects(waitForPageObservation(async () => {
    observations++;
    throw new Error('CDP Runtime.evaluate timed out');
  }, () => true, 'usable page', 35, {evaluationSliceMs: 10}), /Timed out waiting for usable page/);
  const elapsed = Date.now() - startedAt;
  assert.ok(observations >= 1);
  assert.ok(elapsed < 250, `observation exceeded bounded deadline: ${elapsed}ms`);
});

test('native acceptance rejects dead process, wrong foreground and app/renderer crashes', () => {
  const native = {process: '24121\n', foreground: 'topResumedActivity=ActivityRecord{ u0 id.my.aleprinting.humanale/.MainActivity}', crash: ''};
  assert.doesNotThrow(() => assertNativeEvidence(native));
  for (const change of [{process: ''}, {process: 'not-a-pid'}, {foreground: 'topResumedActivity=ActivityRecord{ u0 com.android.launcher/.Launcher}'}, {crash: '>>> id.my.aleprinting.humanale <<<'}, {crash: 'Fatal signal 5 (SIGTRAP) in tid 1 (CrRendererMain)'}, {crash: 'FATAL EXCEPTION: main'}]) {
    assert.throws(() => assertNativeEvidence({...native, ...change}));
  }
  assert.doesNotThrow(() => assertNativeEvidence({...native, crash: 'Fatal signal 6 (SIGABRT) in tid 1 (bt_stack_manage)'}));
});
