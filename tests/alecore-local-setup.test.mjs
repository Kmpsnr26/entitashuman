import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { AleCoreLocalBridge, DEFAULT_ALECORE_LOCAL_MODEL } from '../desktop/alecore-local.mjs';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('AleCore Local setup script verifies the default Ollama model on loopback', async () => {
  const script = await read('../scripts/Setup-AleCore-Local.ps1');
  const bridge = await read('../desktop/alecore-local.mjs');

  assert.match(script, /\$Model\s*=\s*'qwen3\.5:2b'/);
  assert.match(script, /http:\/\/127\.0\.0\.1:11434\/api\/tags/);
  assert.match(script, /\$ollamaCommand\.Source pull \$Model/);
  assert.match(script, /SetEnvironmentVariable\('OLLAMA_MODELS',[^\n]*'User'\)/);
  assert.match(bridge, /DEFAULT_ALECORE_LOCAL_MODEL\s*=\s*'qwen3\.5:2b'/);
  assert.match(bridge, /ALECORE_LOCAL_ORIGIN\s*=\s*'http:\/\/127\.0\.0\.1:11434'/);
  assert.doesNotMatch(script, /0\.0\.0\.0|--host\s+0\.0\.0\.0/i);
});

test('AleCore Local bridge refuses a non-loopback runtime origin', () => {
  assert.throws(
    () => new AleCoreLocalBridge({
      fetchImpl: async () => new Response('{}'),
      origin: 'http://0.0.0.0:11434'
    }),
    /loopback/
  );
});

test('AleCore Local default model matches the Windows setup helper', () => {
  assert.equal(DEFAULT_ALECORE_LOCAL_MODEL, 'qwen3.5:2b');
});
