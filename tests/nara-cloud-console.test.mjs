import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

test('HumanALE Desktop keeps the sandboxed NARA Cloud console open after Owner SSO', async () => {
  const main = await readFile(new URL('desktop/main.cjs', root), 'utf8');
  const renderer = await readFile(new URL('public/app.js', root), 'utf8');
  const html = await readFile(new URL('public/index.html', root), 'utf8');
  const preload = await readFile(new URL('desktop/preload.cjs', root), 'utf8');

  assert.match(main, /nodeIntegration:false,contextIsolation:true,sandbox:true,spellcheck:false/);
  assert.match(main, /will-navigate',guardCloudNavigation/);
  assert.match(main, /will-frame-navigate',guardCloudNavigation/);
  assert.match(main, /const guardCloudNavigation=\(event,navigation\)=>\{const url=event\?\.url\?\?\(typeof navigation==='string'\?navigation:navigation\?\.url\);/);
  assert.match(main, /will-redirect',guardCloudNavigation/);
  assert.match(main, /if\(status\?\.authenticated&&status\?\.available\)cloudLoginWin\?\.setTitle\('NARA Cloud · Live AI & Pengaturan AI Provider'\)/);
  assert.doesNotMatch(main, /if\(status\?\.authenticated&&status\?\.available\)cloudLoginWin\?\.close\(\)/);
  assert.match(renderer, /cloudLogin\.hidden=!cloudMemoryState\.configured/);
  assert.match(renderer, /cloudMemoryState\.authenticated\?'Buka Konsol NARA Cloud':'Login NARA Cloud'/);
  assert.match(html, /id="cloudMemoryLogin"/);
  assert.match(preload, /cloudLogin:\(\)=>ipcRenderer\.invoke\('dudidam:cloud-login'\)/);
  assert.match(main, /function safeCloudNavigation\(value\)\{\s*try\{return cloudAllowedOrigins\.has\(new URL\(value\)\.origin\);\}/);
  assert.match(main, /cloudAllowedOrigins=new Set\(\[cloudOrigin,authOrigin\]\.filter\(Boolean\)\)/);
  const cloudHandler = (name) => {
    const start = main.indexOf(`ipcMain.handle('${name}'`);
    assert.notEqual(start, -1, `Missing ${name} IPC handler`);
    const next = main.indexOf("\n  ipcMain.handle(", start + 1);
    return main.slice(start, next === -1 ? main.length : next);
  };
  for (const name of ['dudidam:cloud-status', 'dudidam:cloud-login', 'dudidam:cloud-context']) {
    assert.match(cloudHandler(name), /if\(!ownerTrusted\(e\)\)/, `${name} must enforce Owner access inside its own handler`);
  }
  assert.doesNotMatch(preload, /cloud-provider|api-key|provider-secret/i);
});
