import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findCopilot } from '../desktop/copilot.mjs';

test('Copilot bridge discovers the per-user GitHubCopilotCLI installation path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'humanale-copilot-path-'));
  const previousLocalAppData = process.env.LOCALAPPDATA;
  const previousConfiguredPath = process.env.GITHUB_COPILOT_CLI_PATH;
  const expected = join(root, 'GitHubCopilotCLI', 'copilot.exe');
  try {
    await mkdir(join(root, 'GitHubCopilotCLI'), { recursive: true });
    await writeFile(expected, 'copilot-cli-test');
    process.env.LOCALAPPDATA = root;
    delete process.env.GITHUB_COPILOT_CLI_PATH;
    assert.equal(await findCopilot(), expected);
  } finally {
    if (previousLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousLocalAppData;
    if (previousConfiguredPath === undefined) delete process.env.GITHUB_COPILOT_CLI_PATH;
    else process.env.GITHUB_COPILOT_CLI_PATH = previousConfiguredPath;
    await rm(root, { recursive: true, force: true });
  }
});

test('Agent Hub discovers the same per-user Copilot CLI before the WinGet fallback', async () => {
  const source = await readFile(new URL('../desktop/agent-hub.mjs', import.meta.url), 'utf8');
  assert.match(source, /join\(process\.env\.LOCALAPPDATA,'GitHubCopilotCLI','copilot\.exe'\)/);
  assert.match(source, /join\(process\.env\.LOCALAPPDATA,'Microsoft','WinGet','Links','copilot\.exe'\)/);
});
