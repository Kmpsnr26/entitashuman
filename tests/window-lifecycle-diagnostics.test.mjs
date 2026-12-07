import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import diagnosticsModule from '../desktop/window-lifecycle-diagnostics.cjs';
import { readFile as readSource } from 'node:fs/promises';

const { createWindowLifecycleDiagnostics } = diagnosticsModule;

function createMockContents(id, processId, title = 'HumanALE god egine · Panel') {
  const contents = new EventEmitter();
  contents.id = id;
  contents.processId = processId;
  contents.windowTitle = title;
  contents.getOSProcessId = () => contents.processId;
  return contents;
}

function createMockApp(userDataPath) {
  const app = new EventEmitter();
  app.getPath = name => {
    assert.equal(name, 'userData');
    return userDataPath;
  };
  return app;
}

function createMockBrowserWindow() {
  return {
    fromWebContents: contents => ({
      getTitle: () => contents.windowTitle
    })
  };
}

test('records renderer lifecycle and process replacement without logging URLs or page content', async () => {
  const userDataPath = await mkdtemp(path.join(tmpdir(), 'humanale-lifecycle-'));
  const app = createMockApp(userDataPath);
  const diagnostics = createWindowLifecycleDiagnostics({
    app,
    BrowserWindow: createMockBrowserWindow(),
    now: () => new Date('2026-12-07T08:00:00.000Z')
  });

  try {
    const contents = createMockContents(17, 4321);
    app.emit('web-contents-created', {}, contents);
    contents.emit('did-finish-load');
    contents.emit('did-finish-load');

    contents.emit('render-process-gone', {}, {
      reason: 'crashed',
      exitCode: 23
    });

    contents.processId = 9876;
    contents.emit('did-finish-load');
    contents.emit('destroyed');

    await diagnostics.flush();

    const raw = await readFile(diagnostics.filePath, 'utf8');
    const records = raw.trim().split('\n').map(line => JSON.parse(line));

    assert.deepEqual(records.map(record => record.event), [
      'web-contents-created',
      'renderer-ready',
      'render-process-gone',
      'renderer-ready',
      'web-contents-destroyed'
    ]);
    assert.equal(records[1].osProcessId, 4321);
    assert.equal(records[2].reason, 'crashed');
    assert.equal(records[2].exitCode, 23);
    assert.equal(records[3].osProcessId, 9876);
    assert.equal(records[0].windowTitle, 'HumanALE god egine · Panel');
    assert.ok(records.every(record => record.webContentsId === 17));
    assert.doesNotMatch(raw, /https?:\/\/|password|token|api[_-]?key/i);

    diagnostics.dispose();
    assert.equal(app.listenerCount('web-contents-created'), 0);
  } finally {
    diagnostics.dispose();
    await rm(userDataPath, { recursive: true, force: true });
  }
});

test('keeps lifecycle JSONL below the configured size limit and retains newest records', async () => {
  const userDataPath = await mkdtemp(path.join(tmpdir(), 'humanale-lifecycle-bounded-'));
  const app = createMockApp(userDataPath);
  const maxBytes = 900;
  const diagnostics = createWindowLifecycleDiagnostics({
    app,
    BrowserWindow: createMockBrowserWindow(),
    maxBytes
  });

  try {
    for (let id = 1; id <= 12; id += 1) {
      app.emit('web-contents-created', {}, createMockContents(id, 5000 + id));
    }

    await diagnostics.flush();

    const raw = await readFile(diagnostics.filePath, 'utf8');
    const records = raw.trim().split('\n').map(line => JSON.parse(line));

    assert.ok(Buffer.byteLength(raw, 'utf8') <= maxBytes);
    assert.ok(records.length > 0);
    assert.equal(records.at(-1).webContentsId, 12);
  } finally {
    diagnostics.dispose();
    await rm(userDataPath, { recursive: true, force: true });
  }
});

test('desktop main process enables the diagnostics hook after Electron is ready', async () => {
  const main = await readSource(new URL('../desktop/main.cjs', import.meta.url), 'utf8');

  assert.match(main, /require\(['"]\.\/window-lifecycle-diagnostics\.cjs['"]\)/);
  assert.match(main, /createWindowLifecycleDiagnostics\(\{app,BrowserWindow\}\)/);
  assert.match(main, /HumanALE lifecycle diagnostics/);
});
