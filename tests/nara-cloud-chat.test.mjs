import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  NaraCloudChatClient,
  NaraCloudFallbackCoordinator,
  NaraCloudChatError
} from '../desktop/nara-cloud-chat.mjs';

const origin = 'https://nara.example.test';
const csrf = 'test-csrf-token-value-1234567890';

function sseResponse(frames, { chunkSize = 0 } = {}) {
  const text = frames.map(([event, data]) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');
  const bytes = new TextEncoder().encode(text);
  const chunks = [];
  const size = chunkSize > 0 ? chunkSize : bytes.length;
  for (let offset = 0; offset < bytes.length; offset += size) {
    chunks.push(bytes.slice(offset, offset + size));
  }
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    }
  }), { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

function fakeContext({ status = null, response = null, requestError = null } = {}) {
  const calls = [];
  const ctx = {
    origin,
    csrfToken: csrf,
    async status() {
      return status || { configured: true, authenticated: true, available: true, displayName: 'Owner Test' };
    },
    async request(path, init = {}) {
      calls.push({ path, init });
      if (requestError) throw requestError;
      return response || sseResponse([
        ['request', { requestId: 'request-test-1' }],
        ['provider', 'openrouter'],
        ['delta', { text: 'Halo ' }],
        ['delta', { text: 'dari NARA Cloud.' }],
        ['done', { provider: 'openrouter', model: 'test-model', fallbackUsed: false }]
      ], { chunkSize: 7 });
    }
  };
  return { ctx, calls };
}

function fakeLocal({ configured = true, runtimeAvailable = true, modelAvailable = true, response = 'Jawaban lokal.' } = {}) {
  const calls = [];
  return {
    calls,
    async status() { return { configured, runtimeAvailable, modelAvailable, model: 'qwen3.5:2b' }; },
    async ask(value) {
      calls.push(value);
      return { text: response, provider: 'alecore-local', model: 'qwen3.5:2b' };
    }
  };
}

test('NARA Cloud client streams SSE using Owner cookies and CSRF without sending local history or memory', async () => {
  const { ctx, calls } = fakeContext();
  const client = new NaraCloudChatClient({ contextClient: ctx });
  const deltas = [];
  const result = await client.ask({
    message: 'Pesan terbaru',
    history: [{ role: 'user', content: 'RIWAYAT LOKAL RAHASIA' }],
    memoryContext: { text: 'MEMORY LOKAL RAHASIA' },
    image: 'data:image/jpeg;base64,QUJDRA=='
  }, { onDelta: value => deltas.push(value) });

  assert.equal(result.text, 'Halo dari NARA Cloud.');
  assert.equal(result.provider, 'nara-cloud');
  assert.equal(result.remoteProvider, 'openrouter');
  assert.equal(result.model, 'test-model');
  assert.deepEqual(deltas, ['Halo ', 'dari NARA Cloud.']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api/ai/stream');

  const request = calls[0].init;
  assert.equal(request.method, 'POST');
  assert.equal(request.credentials, undefined);
  assert.equal(request.headers['X-CSRF-Token'], csrf);
  assert.equal(request.headers.Origin, origin);
  assert.equal(request.headers.Referer, origin + '/');
  assert.equal(request.signal instanceof AbortSignal, true);
  assert.equal(Object.hasOwn(request.headers, 'Authorization'), false);
  assert.deepEqual(JSON.parse(request.body), {
    message: 'Pesan terbaru',
    history: [],
    provider: 'auto'
  });
});

test('NARA Cloud is never contacted when per-message cloud consent is absent', async () => {
  const cloud = fakeContext();
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({
    message: 'Pertanyaan privat',
    history: [{ role: 'user', content: 'Riwayat privat' }],
    allowCloud: false
  });

  assert.equal(cloud.calls.length, 0);
  assert.equal(local.calls.length, 1);
  assert.equal(local.calls[0].history[0].content, 'Riwayat privat');
  assert.equal(result.provider, 'alecore-local');
  assert.equal(result.collaboration.cloudShared, false);
  assert.equal(result.collaboration.fallbackUsed, false);
  assert.match(result.collaboration.summary, /izin berbagi.*belum diberikan/i);
});

test('NARA Cloud is primary after consent and only the current message is sent', async () => {
  const cloud = fakeContext();
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({
    message: 'Tolong jelaskan arsitektur ini.',
    history: [{ role: 'user', content: 'KONTEKS TIDAK BOLEH DIKIRIM' }],
    memoryContext: null,
    allowCloud: true
  });

  assert.equal(result.provider, 'nara-cloud');
  assert.equal(result.text, 'Halo dari NARA Cloud.');
  assert.equal(result.collaboration.cloudShared, true);
  assert.equal(result.collaboration.fallbackUsed, false);
  assert.equal(local.calls.length, 0);
  assert.deepEqual(JSON.parse(cloud.calls[0].init.body), {
    message: 'Tolong jelaskan arsitektur ini.',
    history: [],
    provider: 'auto'
  });
});

test('cloud status requiring login falls back locally without posting the message', async () => {
  const cloud = fakeContext({
    status: { configured: true, authenticated: false, available: false, loginRequired: true }
  });
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({ message: 'Lanjutkan secara lokal.', allowCloud: true });
  assert.equal(cloud.calls.length, 0);
  assert.equal(local.calls.length, 1);
  assert.equal(result.collaboration.cloudShared, false);
  assert.equal(result.collaboration.fallbackUsed, true);
  assert.equal(result.collaboration.fallbackReason, 'NARA_CLOUD_LOGIN_REQUIRED');
  assert.doesNotMatch(result.collaboration.summary, /Pesan mungkin sudah diterima/);
});

test('network failure before the first delta falls back locally and reports possible cloud transmission', async () => {
  const cloud = fakeContext({ requestError: new TypeError('fetch failed') });
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({ message: 'Uji fallback jaringan.', allowCloud: true });
  assert.equal(local.calls.length, 1);
  assert.equal(result.provider, 'alecore-local');
  assert.equal(result.collaboration.fallbackUsed, true);
  assert.equal(result.collaboration.cloudShared, true);
  assert.equal(result.collaboration.fallbackReason, 'NARA_CLOUD_STREAM_INTERRUPTED');
});

test('an SSE provider error before the first delta falls back locally', async () => {
  const cloud = fakeContext({
    response: sseResponse([
      ['request', { requestId: 'request-fail' }],
      ['error', { error: 'AI_UPSTREAM_UNAVAILABLE' }]
    ])
  });
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({ message: 'Uji provider gagal.', allowCloud: true });
  assert.equal(local.calls.length, 1);
  assert.equal(result.collaboration.fallbackUsed, true);
  assert.equal(result.collaboration.fallbackReason, 'AI_UPSTREAM_UNAVAILABLE');
});

test('an interrupted stream after the first delta is not mixed with a second local answer', async () => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('event: delta\ndata: {"text":"sebagian"}\n\n'));
    },
    pull(controller) {
      controller.error(new Error('network closed'));
    }
  }, { highWaterMark: 0 }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  const cloud = fakeContext({ response });
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  await assert.rejects(
    coordinator.run({ message: 'Jangan gandakan jawaban.', allowCloud: true }),
    error => error instanceof NaraCloudChatError
      && error.code === 'NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL'
      && error.receivedDelta === true
  );
  assert.equal(local.calls.length, 0);
});

test('image attachments always remain local even when cloud consent is checked', async () => {
  const cloud = fakeContext();
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({
    message: 'Jelaskan gambar.',
    image: 'data:image/jpeg;base64,QUJDRA==',
    allowCloud: true
  });

  assert.equal(cloud.calls.length, 0);
  assert.equal(local.calls.length, 1);
  assert.equal(result.collaboration.cloudShared, false);
  assert.equal(result.collaboration.fallbackReason, 'image-kept-local');
});


test('NARA Cloud coordinator forwards deltas to the desktop stream callback', async () => {
  const cloud = fakeContext();
  const local = fakeLocal();
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });
  const deltas = [];
  const result = await coordinator.run(
    { message: 'Tampilkan token streaming.', allowCloud: true },
    { onDelta: delta => deltas.push(delta) }
  );

  assert.equal(result.provider, 'nara-cloud');
  assert.deepEqual(deltas, ['Halo ', 'dari NARA Cloud.']);
  assert.equal(local.calls.length, 0);
});

test('an empty completed cloud stream falls back locally instead of accepting a blank answer', async () => {
  const cloud = fakeContext({
    response: sseResponse([
      ['request', { requestId: 'request-empty' }],
      ['done', { provider: 'openrouter', model: 'test-model', fallbackUsed: false }]
    ])
  });
  const local = fakeLocal({ response: 'Jawaban lokal setelah cloud kosong.' });
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  const result = await coordinator.run({ message: 'Uji respons kosong.', allowCloud: true });
  assert.equal(result.text, 'Jawaban lokal setelah cloud kosong.');
  assert.equal(result.collaboration.fallbackUsed, true);
  assert.equal(result.collaboration.fallbackReason, 'NARA_CLOUD_STREAM_EMPTY');
  assert.equal(local.calls.length, 1);
});

test('fallback fails clearly when AleCore Local runtime is not ready', async () => {
  const cloud = fakeContext({ requestError: new TypeError('fetch failed') });
  const local = fakeLocal({ configured: false, runtimeAvailable: false });
  const coordinator = new NaraCloudFallbackCoordinator({
    cloudClient: new NaraCloudChatClient({ contextClient: cloud.ctx }),
    localBridge: local
  });

  await assert.rejects(
    coordinator.run({ message: 'Uji runtime lokal mati.', allowCloud: true }),
    /AleCore Local tidak siap.*Ollama/
  );
  assert.equal(local.calls.length, 0);
});

test('desktop integration keeps chat owner-gated and makes cloud consent explicit', async () => {
  const root = new URL('../', import.meta.url);
  const [main, preload, renderer, html, context] = await Promise.all([
    readFile(new URL('desktop/main.cjs', root), 'utf8'),
    readFile(new URL('desktop/preload.cjs', root), 'utf8'),
    readFile(new URL('public/app.js', root), 'utf8'),
    readFile(new URL('public/index.html', root), 'utf8'),
    readFile(new URL('desktop/nara-cloud-context.mjs', root), 'utf8')
  ]);

  assert.match(main, /ipcMain\.handle\('dudidam:ask',async\(e,value\)=>\{\s*if\(!ownerTrusted\(e\)\)/);
  assert.match(main, /naraChatCoordinator\.run\(payload,\{onDelta:delta=>\{if\(ownerTrusted\(e\)/);
  assert.match(main, /import\('\.\/alecore-local\.mjs'\)/);
  assert.match(main, /import\('\.\/nara-cloud-chat\.mjs'\)/);
  assert.match(preload, /onChatDelta:/);
  assert.match(renderer, /const allowCloud=aiProvider==='nara-cloud'&&\$\('#naraCloudConsent'\)\?\.checked===true/);
  assert.match(renderer, /if\(aiProvider==='nara-cloud'\)/);
  assert.match(renderer,/selectedMemorySource\(\)==='local'\?await prepareDesktopMemoryContext/);
  assert.match(renderer,/Sumber Memory Cloud tidak diambil untuk percakapan ini/);
  assert.match(renderer,/prepareCloudMemoryContext\\(target,provider\\)/);
  assert.match(renderer,/Gunakan context cloud ini untuk/);
  assert.match(renderer,/prepareEffectiveMemoryContext\\(text,'reasoner',aiProvider\\)/);
  assert.match(html, /id="naraCloudConsent" type="checkbox"/);
  assert.doesNotMatch(html, /id="naraCloudConsent" type="checkbox" checked/);
  assert.match(context, /init\.signal\s*\?\?\s*AbortSignal\.timeout/);
});

test('NARA Cloud backend stream endpoint matches the desktop SSE contract and Owner security gates', async () => {
  const root = new URL('../', import.meta.url);
  const routes = await readFile(new URL('nara-cloud/src/routes/ai.routes.ts', root), 'utf8');

  assert.match(routes, /router\.use\(\s*requireApiAuth\s*\)/);
  assert.match(routes, /router\.post\(\s*"\/stream",\s*aiLimiter,\s*requireTrustedOrigin,\s*requireJsonContentType,\s*requireCsrf,/);
  assert.match(routes, /res\.setHeader\(\s*"Content-Type",\s*"text\/event-stream; charset=utf-8"\s*\)/);
  for (const event of ['request', 'provider', 'delta', 'done', 'error']) {
    assert.match(routes, new RegExp('writeSse\\(\\s*res,\\s*"' + event + '"'));
  }
  assert.match(routes, /fallbackUsed:/);
  assert.match(routes, /controller\.signal/);
  assert.match(routes, /res\.end\(\)/);
});

test('cloud stream request includes only the approved message and omits local-only payloads', async () => {
  const { ctx, calls } = fakeContext();
  const client = new NaraCloudChatClient({ contextClient: ctx });
  await client.ask({
    message: 'Hanya pesan yang disetujui.',
    history: [{ role: 'assistant', content: 'JANGAN DIKIRIM' }],
    memoryContext: { approved: true, text: 'MEMORY LOKAL' },
    image: 'data:image/jpeg;base64,QUJDRA=='
  });

  const payload = JSON.parse(calls[0].init.body);
  assert.deepEqual(Object.keys(payload).sort(), ['history', 'message', 'provider']);
  assert.equal(payload.message, 'Hanya pesan yang disetujui.');
  assert.deepEqual(payload.history, []);
  assert.equal(payload.provider, 'auto');
  assert.doesNotMatch(calls[0].init.body, /JANGAN DIKIRIM|MEMORY LOKAL|QUJDRA/);
});

