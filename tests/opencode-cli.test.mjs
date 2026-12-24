import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createOpenCodeCli, findOpenCodeExecutable, parseOpenCodeJsonl } from '../desktop/opencode-cli.mjs';

// This file also serves as a local JSONL-producing CLI fixture.
if (process.argv[2] === '--fixture-opencode') {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  if (input.includes('__wait__')) setInterval(() => {}, 1000);
  else if (input.includes('__error__')) {
    console.log(JSON.stringify({ type: 'error', error: { data: { message: 'Fixture failure' } } }));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({ type: 'step_start' }));
    console.log(JSON.stringify({ type: 'text', part: { id: 'part-1', text: JSON.stringify({ args: process.argv.slice(3), input, cwd: process.cwd() }) } }));
  }
} else {
  const fixture = fileURLToPath(import.meta.url);
  const spawnFixture = (exe, args, options) => spawn(process.execPath, [fixture, '--fixture-opencode', ...args], options);

  test('JSONL text parts are collected and errors are reported', () => {
    const result = parseOpenCodeJsonl([
      JSON.stringify({ type: 'text', part: { id: 'a', text: 'first' } }),
      JSON.stringify({ type: 'text', part: { id: 'a', text: 'updated' } }),
      JSON.stringify({ type: 'text', part: { id: 'b', text: 'second' } }),
      JSON.stringify({ type: 'error', error: { data: { message: 'failed' } } })
    ].join('\n'));
    assert.deepEqual(result, { text: 'updated\nsecond', error: 'failed' });
  });

  test('plan invocation sends the prompt via stdin and resolves cwd per request', async t => {
    let directory = os.tmpdir();
    const cli = createOpenCodeCli({ executable: process.execPath, cwd: () => directory, spawnProcess: spawnFixture });
    t.after(() => cli.stop());
    assert.equal((await cli.status()).configured, true);
    const response = await cli.ask({ message: 'Hello & world', history: [{ role: 'user', content: 'Earlier' }], modelId: 'nvidia/example-model' });
    const actual = JSON.parse(response.text);
    assert.deepEqual(actual.args, ['run', '--format', 'json', '--agent', 'plan', '--standalone', '--model', 'nvidia/example-model']);
    assert.ok(!actual.args.includes('--auto'));
    assert.ok(actual.input.includes('Hello & world'));
    assert.ok(actual.input.includes('Earlier'));
    assert.equal(path.resolve(actual.cwd), path.resolve(directory));
    directory = path.dirname(fixture);
    const next = JSON.parse((await cli.ask({ message: 'Next' })).text);
    assert.equal(path.resolve(next.cwd), path.resolve(directory));
  });

  test('cancel and stop terminate a running request', async t => {
    let started;
    const cli = createOpenCodeCli({ executable: process.execPath, spawnProcess: (...args) => {
      const child = spawnFixture(...args); started?.(); return child;
    } });
    t.after(() => cli.stop());
    for (const method of ['signal', 'stop']) {
      const ready = new Promise(resolve => { started = resolve; });
      const controller = new AbortController();
      const result = cli.ask({ message: '__wait__', signal: controller.signal });
      await ready;
      method === 'signal' ? controller.abort() : cli.stop();
      await assert.rejects(result, /dibatalkan/);
    }
  });

  test('CLI failures and invalid model IDs produce clear errors', async t => {
    const cli = createOpenCodeCli({ executable: process.execPath, spawnProcess: spawnFixture });
    t.after(() => cli.stop());
    await assert.rejects(cli.ask({ message: '__error__' }), /Fixture failure/);
    await assert.rejects(cli.ask({ message: 'Hi', modelId: 'provider/model & other' }), /provider\/model/);
    await assert.rejects(cli.ask({ message: 'Hi', image: 'data:image/jpeg;base64,abc' }), /lampiran gambar/);
  });

  test('Windows npm shim resolves to the native executable when available', async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'humanale-opencode-fixture-'));
    const native = path.join(dir, 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe');
    await fs.mkdir(path.dirname(native), { recursive: true });
    await fs.writeFile(native, 'fixture');
    await fs.writeFile(path.join(dir, 'opencode.cmd'), 'fixture');
    t.after(async () => {
      assert.equal(path.dirname(dir), os.tmpdir());
      assert.ok(path.basename(dir).startsWith('humanale-opencode-fixture-'));
      await fs.rm(dir, { recursive: true, force: true });
    });
    assert.equal(await findOpenCodeExecutable(undefined, { platform: 'win32', env: { PATH: dir } }), native);
    await fs.rm(native);
    assert.equal(await findOpenCodeExecutable(undefined, { platform: 'win32', env: { PATH: dir } }), null);
  });
}
