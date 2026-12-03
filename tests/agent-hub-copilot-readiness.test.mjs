import test from 'node:test';
import assert from 'node:assert/strict';
import { copilotRuntimeReady, cursorClaudeReadiness } from '../desktop/agent-hub.mjs';

test('Copilot CLI installation alone is not authenticated executor readiness', () => {
  assert.equal(copilotRuntimeReady({
    installed: true,
    configured: true,
    authenticated: false,
    verified: false,
    busy: false
  }), false);
});

test('Copilot login or a successful request proves readiness only while the CLI is installed and idle', () => {
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: true,
    verified: false,
    busy: false
  }), true);
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: false,
    verified: true,
    busy: false
  }), true);
  assert.equal(copilotRuntimeReady({
    installed: true,
    authenticated: true,
    verified: true,
    busy: true
  }), false);
  assert.equal(copilotRuntimeReady({
    installed: false,
    authenticated: true,
    verified: true,
    busy: false
  }), false);
});


test('Cursor and Claude are not counted as structured executors until HumanALE receives a non-empty CLI response', async () => {
  const source = await (await import('node:fs/promises')).readFile(
    new URL('../desktop/agent-hub.mjs', import.meta.url),
    'utf8'
  );
  assert.match(source, /this\.verifiedExecutors=new Set\(\)/);
  assert.match(source, /if\(!this\.verifiedExecutors\.has\(id\)\)continue/);
  assert.match(source, /this\.verifiedExecutors\.add\(id\)/);
  assert.match(source, /directResult\.text!=='Agent selesai tanpa output teks\.'/);
});


test('Cursor and Claude require verified runtime responses before structured-agent readiness', async () => {
  const source = await (await import('node:fs/promises')).readFile(
    new URL('../desktop/agent-hub.mjs', import.meta.url),
    'utf8'
  );
  assert.match(source, /this\.verifiedExecutors=new Set\(\)/);
  assert.match(source, /if\(!this\.verifiedExecutors\.has\(id\)\)continue/);
  assert.match(source, /this\.verifiedExecutors\.add\(id\)/);
  assert.match(source, /directResult\.text!=='Agent selesai tanpa output teks\.'/);
});


test('Cursor and Claude allow an initial direct Analyze probe but are not structured-ready until a real response', () => {
  const installedOnly = cursorClaudeReadiness({ installed: true, verified: false });
  assert.deepEqual(installedOnly, {
    canRun: true,
    structuredReady: false,
    verified: false
  });

  const verified = cursorClaudeReadiness({ installed: true, verified: true });
  assert.deepEqual(verified, {
    canRun: true,
    structuredReady: true,
    verified: true
  });

  const missing = cursorClaudeReadiness({ installed: false, verified: true });
  assert.deepEqual(missing, {
    canRun: false,
    structuredReady: false,
    verified: false
  });
});

test('Developer Agent UI gives unverified Cursor and Claude a manual first-probe action only', async () => {
  const source = await (await import('node:fs/promises')).readFile(
    new URL('../public/app.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /Siapkan uji koneksi/);
  assert.match(source, /Balas tepat dengan HUMANALE_AGENT_CONNECTION_TEST_OK/);
  assert.match(source, /Centang izin cloud untuk pesan ini, lalu tekan Jalankan Agent/);
  assert.match(source, /selected\.structuredReady===true/);
  assert.match(source, /agent\.structuredReady===true&&WORK_AGENT_IDS\.includes\(id\)/);
});
