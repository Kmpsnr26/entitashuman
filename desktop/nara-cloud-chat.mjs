import { validateChat } from './bridge.mjs';

const DEFAULT_STREAM_TIMEOUT_MS = 180_000;

const ERROR_MESSAGES = Object.freeze({
  NARA_CLOUD_NOT_CONFIGURED: 'NARA Cloud belum dikonfigurasi pada aplikasi ini.',
  NARA_CLOUD_LOGIN_REQUIRED: 'Sesi Owner NARA Cloud belum aktif. Login melalui panel NARA Cloud, lalu coba lagi.',
  NARA_CLOUD_AUTH_REQUIRED: 'Autentikasi NARA Cloud belum dapat diverifikasi.',
  NARA_CLOUD_UNAVAILABLE: 'Layanan NARA Cloud belum tersedia.',
  NARA_CLOUD_CSRF_UNAVAILABLE: 'Token keamanan NARA Cloud belum tersedia. Periksa kembali sesi Owner.',
  NARA_CLOUD_REQUEST_TIMEOUT: 'NARA Cloud melewati batas waktu sebelum jawaban dimulai.',
  NARA_CLOUD_STREAM_INTERRUPTED: 'Koneksi NARA Cloud terputus sebelum jawaban dimulai.',
  NARA_CLOUD_STREAM_EMPTY: 'NARA Cloud tidak memberikan teks jawaban.',
  NARA_CLOUD_STREAM_INVALID: 'Format aliran jawaban NARA Cloud tidak valid.',
  NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL: 'Aliran NARA Cloud terputus setelah jawaban dimulai. Jawaban tidak digabung dengan AleCore Local agar tidak menghasilkan teks duplikat. Kirim ulang tanpa izin cloud untuk memakai AleCore Local.'
});

export class NaraCloudChatError extends Error {
  constructor(code, { requestSent = false, receivedDelta = false } = {}) {
    const safeCode = String(code || 'NARA_CLOUD_UNAVAILABLE');
    super(ERROR_MESSAGES[safeCode] || safeCode);
    this.name = 'NaraCloudChatError';
    this.code = safeCode;
    this.requestSent = Boolean(requestSent);
    this.receivedDelta = Boolean(receivedDelta);
  }
}

function decodeFrame(frame) {
  let event = 'message';
  const data = [];

  for (const line of String(frame || '').split(/\r?\n/)) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      data.push(line.slice(5).replace(/^ /, ''));
    }
  }

  if (!data.length) return null;
  const raw = data.join('\n');
  let value = raw;
  try {
    value = JSON.parse(raw);
  } catch {
    // Some SSE events, such as provider, may contain a plain-text value.
  }
  return { event, data: value };
}

async function consumeStream(response, { onDelta = null } = {}) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    throw new NaraCloudChatError('NARA_CLOUD_STREAM_INVALID', { requestSent: true });
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let donePayload = null;
  let eventError = '';
  let requestId = '';

  const consumeFrame = frame => {
    const item = decodeFrame(frame);
    if (!item) return;

    if (item.event === 'request') {
      requestId = typeof item.data?.requestId === 'string' ? item.data.requestId : '';
      return;
    }

    if (item.event === 'delta') {
      const delta = typeof item.data?.text === 'string' ? item.data.text : '';
      if (delta) {
        text += delta;
        if (typeof onDelta === 'function') {
          try { onDelta(delta); } catch {}
        }
      }
      return;
    }

    if (item.event === 'done') {
      donePayload = item.data && typeof item.data === 'object' ? item.data : {};
      return;
    }

    if (item.event === 'error') {
      eventError = typeof item.data?.error === 'string'
        ? item.data.error
        : 'NARA_CLOUD_STREAM_INVALID';
    }
  };

  try {
    let reading = true;
    while (reading) {
      const part = await reader.read();
      if (part.done) {
        buffer += decoder.decode();
        break;
      }

      buffer += decoder.decode(part.value, { stream: true });
      while (true) {
        const separator = /\r?\n\r?\n/.exec(buffer);
        if (!separator) break;
        const frame = buffer.slice(0, separator.index);
        buffer = buffer.slice(separator.index + separator[0].length);
        consumeFrame(frame);
        if (donePayload || eventError) {
          reading = false;
          break;
        }
      }
    }

    if (!donePayload && !eventError && buffer.trim()) {
      consumeFrame(buffer);
    }
  } catch (error) {
    if (text) {
      throw new NaraCloudChatError('NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL', {
        requestSent: true,
        receivedDelta: true
      });
    }
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new NaraCloudChatError(
      timedOut ? 'NARA_CLOUD_REQUEST_TIMEOUT' : 'NARA_CLOUD_STREAM_INTERRUPTED',
      { requestSent: true }
    );
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  if (eventError) {
    if (text) {
      throw new NaraCloudChatError('NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL', {
        requestSent: true,
        receivedDelta: true
      });
    }
    throw new NaraCloudChatError(eventError, { requestSent: true });
  }

  if (!donePayload) {
    if (text) {
      throw new NaraCloudChatError('NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL', {
        requestSent: true,
        receivedDelta: true
      });
    }
    throw new NaraCloudChatError('NARA_CLOUD_STREAM_INTERRUPTED', { requestSent: true });
  }

  if (!text.trim()) {
    throw new NaraCloudChatError('NARA_CLOUD_STREAM_EMPTY', { requestSent: true });
  }

  return {
    text: text.trim(),
    provider: 'nara-cloud',
    remoteProvider: typeof donePayload.provider === 'string' ? donePayload.provider : '',
    model: typeof donePayload.model === 'string' ? donePayload.model : '',
    requestId,
    fallbackUsed: donePayload.fallbackUsed === true
  };
}

export class NaraCloudChatClient {
  constructor({ contextClient, timeoutMs = DEFAULT_STREAM_TIMEOUT_MS } = {}) {
    if (!contextClient || typeof contextClient.status !== 'function' || typeof contextClient.request !== 'function') {
      throw new TypeError('NaraCloudChatClient membutuhkan contextClient NARA Cloud.');
    }
    this.contextClient = contextClient;
    this.timeoutMs = Math.max(5_000, Math.min(180_000, Number(timeoutMs) || DEFAULT_STREAM_TIMEOUT_MS));
  }

  async ask(value = {}, { onDelta = null } = {}) {
    const data = validateChat({ message: value.message });
    let status;

    try {
      status = await this.contextClient.status();
    } catch {
      throw new NaraCloudChatError('NARA_CLOUD_UNAVAILABLE');
    }

    if (status?.configured !== true) {
      throw new NaraCloudChatError('NARA_CLOUD_NOT_CONFIGURED');
    }
    if (status?.authenticated !== true) {
      throw new NaraCloudChatError(status?.loginRequired ? 'NARA_CLOUD_LOGIN_REQUIRED' : 'NARA_CLOUD_AUTH_REQUIRED');
    }
    if (status?.available !== true) {
      throw new NaraCloudChatError('NARA_CLOUD_UNAVAILABLE');
    }

    const origin = this.contextClient.origin;
    const csrfToken = this.contextClient.csrfToken;
    if (typeof csrfToken !== 'string' || csrfToken.length < 16) {
      throw new NaraCloudChatError('NARA_CLOUD_CSRF_UNAVAILABLE');
    }

    let response;
    try {
      response = await this.contextClient.request('/api/ai/stream', {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream, application/json',
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
          Origin: origin,
          Referer: origin + '/'
        },
        // Only the current message crosses the cloud boundary. Local history,
        // memory context, and image payloads are intentionally not forwarded.
        body: JSON.stringify({
          message: data.message,
          history: [],
          provider: 'auto'
        }),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new NaraCloudChatError(
        timedOut ? 'NARA_CLOUD_REQUEST_TIMEOUT' : 'NARA_CLOUD_STREAM_INTERRUPTED',
        { requestSent: true }
      );
    }

    if (!response?.ok) {
      let payload = {};
      try { payload = await response.json(); } catch {}
      if (response?.status === 401) this.contextClient.csrfToken = '';
      const code = typeof payload?.error === 'string'
        ? payload.error
        : response?.status === 401
          ? 'NARA_CLOUD_LOGIN_REQUIRED'
          : response?.status === 429
            ? 'AI_RATE_LIMITED'
            : response?.status >= 500
              ? 'NARA_CLOUD_UNAVAILABLE'
              : 'NARA_CLOUD_REQUEST_REJECTED';
      throw new NaraCloudChatError(code, { requestSent: true });
    }

    return consumeStream(response, { onDelta });
  }
}

export class NaraCloudFallbackCoordinator {
  constructor({ cloudClient, localBridge } = {}) {
    if (!cloudClient || typeof cloudClient.ask !== 'function') {
      throw new TypeError('NaraCloudFallbackCoordinator membutuhkan cloudClient.');
    }
    if (!localBridge || typeof localBridge.ask !== 'function' || typeof localBridge.status !== 'function') {
      throw new TypeError('NaraCloudFallbackCoordinator membutuhkan AleCore Local bridge.');
    }
    this.cloudClient = cloudClient;
    this.localBridge = localBridge;
    this.pending = false;
  }

  async run(value = {}, { onDelta = null } = {}) {
    if (this.pending) throw new Error('Tunggu percakapan AleCore AI sebelumnya selesai.');
    this.pending = true;

    try {
      const data = validateChat(value);
      if (value.allowCloud !== true) {
        return await this.answerLocally(data, 'cloud-consent-required', false, false);
      }
      if (data.image) {
        return await this.answerLocally(data, 'image-kept-local', false, false);
      }

      try {
        const result = await this.cloudClient.ask({ message: data.message }, { onDelta });
        if (!result || typeof result.text !== 'string' || !result.text.trim()) {
          throw new NaraCloudChatError('NARA_CLOUD_STREAM_EMPTY', { requestSent: true });
        }
        return {
          ...result,
          collaboration: {
            mode: 'nara-cloud-primary',
            cloudShared: true,
            fallbackUsed: false,
            fallbackReason: '',
            summary: 'NARA Cloud menjawab melalui provider server. Hanya pesan terbaru yang dikirim; riwayat, foto, dan memory context tetap lokal.'
          }
        };
      } catch (error) {
        if (error?.receivedDelta === true) {
          throw new NaraCloudChatError('NARA_CLOUD_STREAM_INTERRUPTED_AFTER_PARTIAL', {
            requestSent: true,
            receivedDelta: true
          });
        }
        const reason = typeof error?.code === 'string' ? error.code : 'NARA_CLOUD_UNAVAILABLE';
        return await this.answerLocally(data, reason, error?.requestSent === true, true);
      }
    } finally {
      this.pending = false;
    }
  }

  async answerLocally(data, reason, cloudShared, fallbackUsed) {
    let status;
    try {
      status = await this.localBridge.status();
    } catch {
      status = { configured: false, runtimeAvailable: false };
    }

    if (status?.configured !== true) {
      const detail = status?.runtimeAvailable === false
        ? 'Ollama di komputer ini belum berjalan.'
        : status?.modelAvailable === false
          ? 'Model AleCore Local belum terpasang.'
          : 'Status runtime AleCore Local belum dapat diverifikasi.';
      throw new Error('AleCore Local tidak siap sebagai jawaban lokal/fallback: ' + detail);
    }

    const result = await this.localBridge.ask(data);
    if (!result || typeof result.text !== 'string' || !result.text.trim()) {
      throw new Error('AleCore Local belum memberikan balasan teks yang dapat digunakan.');
    }

    const summary = reason === 'cloud-consent-required'
      ? 'NARA Cloud tidak dipanggil karena izin berbagi untuk pesan ini belum diberikan; jawaban diproses oleh AleCore Local.'
      : reason === 'image-kept-local'
        ? 'Foto dan pesan diproses secara lokal; NARA Cloud tidak dipanggil.'
        : fallbackUsed && cloudShared
          ? 'NARA Cloud tidak menyelesaikan jawaban sebelum token pertama; AleCore Local mengambil alih. Pesan mungkin sudah diterima server NARA Cloud.'
          : fallbackUsed
            ? 'NARA Cloud tidak dapat dipakai sebelum pesan dikirim; AleCore Local mengambil alih tanpa mengirim pesan ke Cloud.'
            : 'Jawaban diproses oleh AleCore Local tanpa mengirim pesan ke NARA Cloud.';

    return {
      ...result,
      provider: 'alecore-local',
      fallbackUsed: Boolean(fallbackUsed),
      collaboration: {
        mode: 'nara-cloud-primary-local-fallback',
        cloudShared: Boolean(cloudShared),
        fallbackUsed: Boolean(fallbackUsed),
        fallbackReason: reason,
        summary
      }
    };
  }
}
