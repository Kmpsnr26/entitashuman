import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';

async function fileExists(file) {
  try { return (await fs.stat(file)).isFile(); } catch { return false; }
}

// Windows npm installations often expose a .cmd shim and a native executable.
export async function findOpenCodeExecutable(executable, { platform = process.platform, env = process.env } = {}) {
  const windows = platform === 'win32';
  const directories = String(env.PATH || env.Path || '').split(windows ? ';' : ':').filter(Boolean);
  const requested = executable || 'opencode';
  const bases = /[\\/]/.test(requested) ? [path.resolve(requested)] : directories.map(dir => path.join(dir, requested));
  for (const base of bases) {
    const extension = path.extname(base).toLowerCase();
    const candidates = windows
      ? extension === '.exe' ? [base]
        : [
          path.join(path.dirname(base), 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe'),
          ...(extension === '.cmd' || extension === '.bat' ? [] : [base + '.exe'])
        ]
      : [base];
    for (const candidate of candidates) if (await fileExists(candidate)) return candidate;
  }
  return null;
}

export function parseOpenCodeJsonl(lines) {
  const parts = new Map();
  let anonymous = 0, error = '';
  for (const line of String(lines || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type === 'error') {
      error = String(event.error?.data?.message || event.error?.message || event.message || 'OpenCode melaporkan kesalahan.').slice(0, 500);
    }
    if (event.type === 'text') {
      const text = event.part?.text ?? event.text;
      if (typeof text === 'string') parts.set(event.part?.id || 'part-' + (++anonymous), text);
    }
  }
  return { text: [...parts.values()].join('\n').trim(), error };
}

function invocation(executable, modelId) {
  const args = ['run', '--format', 'json', '--agent', 'plan', '--standalone'];
  if (modelId) args.push('--model', modelId);
  return { executable, args };
}

function terminate(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
    const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    killer.on('error', () => child.kill());
  } else child.kill();
}

export function createOpenCodeCli({ executable, cwd = () => process.cwd(), timeoutMs = 180000, spawnProcess = spawn } = {}) {
  let active = null, pending = false, generation = 0;
  const timeout = Math.max(1000, Math.min(300000, Number(timeoutMs) || 180000));
  return {
    async status() {
      const found = await findOpenCodeExecutable(executable);
      return { configured: Boolean(found), mode: 'opencode-cli', busy: pending };
    },
    async ask({ message, history = [], modelId, signal, image } = {}) {
      if (pending) throw new Error('Tunggu tugas OpenCode sebelumnya selesai.');
      if (image) throw new Error('OpenCode CLI belum mendukung lampiran gambar dari HumanALE.');
      if (typeof message !== 'string' || !message.trim() || message.length > 16000) throw new Error('Pesan OpenCode tidak valid.');
      if (modelId && (typeof modelId !== 'string' || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:/@#+-]+$/.test(modelId) || modelId.length > 200)) {
        throw new Error('Model OpenCode harus menggunakan format provider/model.');
      }
      if (signal?.aborted) throw new Error('Tugas OpenCode dibatalkan.');
      pending = true;
      const requestGeneration = generation;
      try {
        const found = await findOpenCodeExecutable(executable);
        if (!found) throw new Error(process.platform === 'win32'
          ? 'OpenCode CLI native (.exe) tidak ditemukan. Shim .cmd dan .bat tidak didukung.'
          : 'OpenCode CLI belum terpasang atau tidak ditemukan.');
        if (requestGeneration !== generation || signal?.aborted) throw new Error('Tugas OpenCode dibatalkan.');
        const command = invocation(found, modelId);
        const cleanHistory = Array.isArray(history) ? history.slice(-10).filter(item =>
          ['user', 'assistant'].includes(item?.role) && typeof item.content === 'string'
        ).map(item => ({ role: item.role, content: item.content.slice(0, 7500) })) : [];
        const input = cleanHistory.length ? 'Riwayat percakapan:\n' + JSON.stringify(cleanHistory) + '\n\nPermintaan saat ini:\n' + message : message;
        const workingDirectory = typeof cwd === 'function' ? cwd() : cwd;
        return await new Promise((resolve, reject) => {
          let child, timer, settled = false, output = '', stderr = '';
          const abort = () => finish(new Error('Tugas OpenCode dibatalkan.'), true);
          function finish(error, stop = false, value) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            if (stop) terminate(child);
            if (active?.child === child) active = null;
            error ? reject(error) : resolve(value);
          }
          try {
            child = spawnProcess(command.executable, command.args, {
              cwd: workingDirectory, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
            });
            active = { child, cancel: abort };
            timer = setTimeout(() => finish(new Error('Waktu tugas OpenCode terlampaui.'), true), timeout);
            signal?.addEventListener('abort', abort, { once: true });
            if (signal?.aborted) { abort(); return; }
            child.stdout.setEncoding('utf8');
            child.stdout.on('data', chunk => {
              output += chunk;
              if (output.length > 2 * 1024 * 1024) finish(new Error('Keluaran OpenCode terlalu besar.'), true);
            });
            child.stderr.setEncoding('utf8');
            child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-16000); });
            child.stdin.on('error', () => {});
            child.on('error', error => finish(new Error('OpenCode CLI gagal dijalankan: ' + error.message)));
            child.on('close', code => {
              const parsed = parseOpenCodeJsonl(output);
              if (parsed.error) return finish(new Error(parsed.error));
              if (code !== 0) return finish(new Error('OpenCode berhenti dengan kode ' + code + '. Periksa versi CLI dan konfigurasi lokal.'));
              if (!parsed.text) return finish(new Error('OpenCode tidak mengembalikan teks. Periksa hasil atau izin di OpenCode.'));
              finish(null, false, { text: parsed.text });
            });
            child.stdin.end(input);
          } catch (error) { finish(error, true); }
        });
      } finally { pending = false; }
    },
    stop() { generation++; active?.cancel(); }
  };
}
