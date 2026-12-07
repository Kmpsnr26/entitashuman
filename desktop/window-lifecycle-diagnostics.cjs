const { mkdir, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const DEFAULT_MAX_LOG_BYTES = 256 * 1024;

function readProcessId(contents) {
  try {
    const value = contents?.getOSProcessId?.();
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function readWindowTitle(BrowserWindow, contents) {
  try {
    const value = BrowserWindow.fromWebContents(contents)?.getTitle?.();
    if (typeof value !== 'string' || !value) return null;
    return value.replace(/[\\r\\n\\t]/g, ' ').slice(0, 100);
  } catch {
    return null;
  }
}

async function writeBoundedLine(filePath, line, maxBytes) {
  await mkdir(path.dirname(filePath), { recursive: true });

  let existing = '';
  try {
    existing = await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const combined = existing + line;
  if (Buffer.byteLength(combined, 'utf8') <= maxBytes) {
    await writeFile(filePath, combined, 'utf8');
    return;
  }

  const buffer = Buffer.from(combined, 'utf8');
  let start = Math.max(0, buffer.length - maxBytes);
  const nextBoundary = buffer.indexOf(0x0a, start);
  if (nextBoundary >= 0 && nextBoundary + 1 < buffer.length) {
    start = nextBoundary + 1;
  }

  let retained = buffer.subarray(start).toString('utf8');
  while (Buffer.byteLength(retained, 'utf8') > maxBytes) {
    const boundary = retained.indexOf('\\n');
    if (boundary < 0) {
      retained = line;
      break;
    }
    retained = retained.slice(boundary + 1);
  }

  if (!retained.endsWith('\\n')) {
    const boundary = retained.lastIndexOf('\\n');
    retained = boundary >= 0 ? retained.slice(0, boundary + 1) : '';
  }

  await writeFile(filePath, retained, 'utf8');
}

function createWindowLifecycleDiagnostics({
  app,
  BrowserWindow,
  maxBytes = DEFAULT_MAX_LOG_BYTES,
  now = () => new Date()
} = {}) {
  if (!app || typeof app.on !== 'function' || typeof app.getPath !== 'function') {
    throw new TypeError('A valid Electron app instance is required.');
  }
  if (!BrowserWindow || typeof BrowserWindow.fromWebContents !== 'function') {
    throw new TypeError('BrowserWindow.fromWebContents is required.');
  }

  const userDataPath = app.getPath('userData');
  if (typeof userDataPath !== 'string' || !userDataPath) {
    throw new TypeError('Electron userData path is unavailable.');
  }

  const logPath = path.join(userDataPath, 'diagnostics', 'window-lifecycle.jsonl');
  const byteLimit = Number.isFinite(maxBytes)
    ? Math.max(512, Math.floor(maxBytes))
    : DEFAULT_MAX_LOG_BYTES;

  let pendingWrites = Promise.resolve();
  let disposed = false;
  let writeWarningIssued = false;

  function enqueue(event, contents, details = {}) {
    if (disposed) return;

    const date = now();
    const record = {
      timestamp: date instanceof Date ? date.toISOString() : String(date),
      event,
      webContentsId: Number.isInteger(contents?.id) ? contents.id : null,
      osProcessId: readProcessId(contents),
      windowTitle: readWindowTitle(BrowserWindow, contents),
      ...details
    };
    const line = JSON.stringify(record) + '\\n';

    pendingWrites = pendingWrites
      .then(() => writeBoundedLine(logPath, line, byteLimit))
      .catch(error => {
        if (!writeWarningIssued) {
          writeWarningIssued = true;
          console.warn('[HumanALE lifecycle diagnostics] Unable to write diagnostic log:', error?.message || 'Unknown error');
        }
      });
  }

  function onWebContentsCreated(_event, contents) {
    if (!contents || typeof contents.on !== 'function') return;

    let lastReadyProcessId = null;
    let hasReadyProcess = false;

    enqueue('web-contents-created', contents);

    contents.on('did-finish-load', () => {
      const processId = readProcessId(contents);
      if (hasReadyProcess && processId === lastReadyProcessId) return;
      hasReadyProcess = true;
      lastReadyProcessId = processId;
      enqueue('renderer-ready', contents);
    });

    contents.on('render-process-gone', (_event, details = {}) => {
      const reason = typeof details.reason === 'string' &&
        /^[a-z0-9_-]{1,48}$/i.test(details.reason)
        ? details.reason
        : 'unknown';
      enqueue('render-process-gone', contents, {
        reason,
        exitCode: Number.isInteger(details.exitCode) ? details.exitCode : null
      });
    });

    contents.once('destroyed', () => {
      enqueue('web-contents-destroyed', contents);
    });
  }

  app.on('web-contents-created', onWebContentsCreated);

  return {
    filePath: logPath,
    flush: () => pendingWrites,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      app.removeListener?.('web-contents-created', onWebContentsCreated);
    }
  };
}

module.exports = {
  createWindowLifecycleDiagnostics,
  DEFAULT_MAX_LOG_BYTES
};
