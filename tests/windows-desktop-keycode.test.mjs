import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { desktopActionTimeout, validateDesktopAction } from '../desktop/windows-desktop-actions.mjs';

test('Windows key codes use supported UInt16 values', { skip: process.platform !== 'win32' }, () => {
  const bridge = fileURLToPath(new URL('../desktop/windows-desktop-bridge.ps1', import.meta.url)).replaceAll("'", "''");
  const script = `
    $tokens=$null; $errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile('${bridge}',[ref]$tokens,[ref]$errors)
    if ($errors.Count) { throw 'Bridge syntax error' }
    $fn=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'KeyCode'},$true)
    if (!$fn) { throw 'KeyCode not found' }
    . ([scriptblock]::Create($fn.Extent.Text))
    $values=@('ENTER','F1','F12','S','7','CTRL' | ForEach-Object { $code=KeyCode $_; @{value=[int]$code; type=$code.GetType().Name} })
    ConvertTo-Json -InputObject $values -Compress
  `;
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const output = execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true });
  const values = JSON.parse(output.trim());
  assert.deepEqual(values.map(x => x.value), [13, 112, 123, 83, 55, 17]);
  assert.ok(values.every(x => x.type === 'UInt16'));
});

test('desktop text preserves accented, non-Latin and supplementary characters', () => {
  const text = 'HumanALE Uji café 日本 🚀 48271';
  assert.deepEqual(validateDesktopAction('desktop_type', { text }), { text });
});

test('typing timeout accounts for Unicode pacing and remains bounded', () => {
  assert.equal(desktopActionTimeout('desktop_windows'), 30000);
  assert.equal(desktopActionTimeout('desktop_type', { text: 'short' }), 30000);
  assert.equal(desktopActionTimeout('desktop_type', { text: 'a'.repeat(2000) }), 30000);
  assert.equal(desktopActionTimeout('desktop_type', { text: '🚀'.repeat(1000) }), 110000);
  assert.equal(desktopActionTimeout('desktop_type', { text: '🚀'.repeat(2000) }), 120000);
});
