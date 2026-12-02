import { createMobileStreamParser } from "./mobile-console-stream.js";

export const mobileConsoleHtml = `<!doctype html>
<html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex,nofollow,noarchive"><title>NARA · Live AI</title><link rel="stylesheet" href="/mobile-console.css"><script src="/mobile-console.js" defer></script></head>
<body><main><header><div><p class="eyebrow">NARA / HUMANALE</p><h1>Live AI Console</h1><p id="owner">Memeriksa sesi Owner…</p></div><button id="logout" type="button" disabled>Keluar</button></header>
<section class="connection" aria-label="Koneksi runtime"><strong id="connection" role="status">Belum terhubung</strong><p id="readiness">Memeriksa server dan konfigurasi provider…</p><div class="controls"><label for="provider">Provider AI</label><select id="provider" disabled><option value="auto">Otomatis</option></select><button id="refresh" type="button">Periksa koneksi</button></div><ul id="providers"></ul></section>
<section class="connection" id="provider-settings" aria-label="Konfigurasi AI Provider">
<h2>Pengaturan AI Provider</h2><p id="vault-status">Memeriksa penyimpanan rahasia…</p>
<form id="provider-config"><label for="managed-provider">Provider</label><select id="managed-provider"><option value="openai">OpenAI</option><option value="gemini">Gemini</option><option value="anthropic">Anthropic</option><option value="groq">Groq</option><option value="openrouter">OpenRouter</option></select>
<label for="managed-model">Nama model</label><input id="managed-model" maxlength="120" required autocomplete="off">
<label for="managed-key">API key (tidak akan ditampilkan kembali)</label><input id="managed-key" type="password" minlength="16" maxlength="4096" autocomplete="new-password" required>
<label><input id="managed-enabled" type="checkbox" checked> Aktifkan provider setelah disimpan</label>
<div class="actions"><button id="provider-save" type="submit" disabled>Simpan dan aktifkan</button><button id="provider-test" type="button" disabled>Uji koneksi</button></div></form>
<ul id="managed-providers"></ul><p id="provider-message" role="status" aria-live="polite"></p>
</section>
<section id="transcript" aria-label="Percakapan"><p class="intro">Kirim pesan untuk menerima jawaban langsung dari AI Gateway. Percakapan hanya disimpan selama halaman ini terbuka. Kesiapan konfigurasi provider bukan bukti keberhasilan inferensi; hasil streaming akan mengonfirmasinya.</p></section>
<p id="activity" role="status" aria-live="polite">Menunggu koneksi.</p><form id="chat"><label for="message">Pesan untuk NARA</label><textarea id="message" maxlength="12000" rows="3" placeholder="Apa yang ingin kita kerjakan?" required></textarea><div class="actions"><button id="send" type="submit" disabled>Kirim</button><button id="stop" type="button" disabled>Hentikan</button></div></form>
<p class="footnote">Akses menggunakan sesi Owner yang sudah ada. Console ini menyediakan chat AI streaming; kontrol perangkat dan autopilot tidak dijalankan oleh halaman ini.</p></main></body></html>`;

export const mobileConsoleCss = `:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#06131c;color:#e3f5fc}*{box-sizing:border-box}body{margin:0}main{max-width:840px;margin:auto;padding:24px 18px calc(24px + env(safe-area-inset-bottom))}header{display:flex;justify-content:space-between;align-items:center;gap:16px}h1{font-size:clamp(1.5rem,5vw,2rem);margin:4px 0}.eyebrow{font-size:.72rem;letter-spacing:.2em;color:#70daec}p{line-height:1.6}.connection{background:#102633;border:1px solid #244450;border-radius:16px;padding:18px;margin:20px 0}.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center}button,select,textarea,input{font:inherit;color:inherit;border:1px solid #365461;border-radius:10px;padding:12px;background:#142d3b}select{font:inherit;color:inherit;border:1px solid #365461;border-radius:10px;padding:12px;background:#142d3b}#provider-config{display:grid;gap:8px}#provider-config input:not([type=checkbox]){width:100%}#provider-settings h2{font-size:1.15rem}#managed-providers{font-size:.85rem;color:#a6cad7}button{cursor:pointer;min-height:44px}button:disabled{opacity:.45;cursor:default}button:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid #80eaff;outline-offset:3px}#send{background:#176478;border-color:#51cce9}#providers{padding-left:20px;font-size:.83rem;color:#a6cad7}#transcript{display:flex;flex-direction:column;gap:12px}.intro,.footnote{font-size:.85rem;color:#9bb9c5}.bubble{margin:0;padding:14px 16px;background:#102633;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere}.bubble.user{background:#173b4a;margin-left:24px}.bubble.assistant{margin-right:24px}.bubble small{display:block;color:#70daec;margin-bottom:8px}.bubble.incomplete{border:1px solid #a46a4f}#activity{color:#80eaff;font-size:.88rem;min-height:1.5em}form label{display:block;margin-bottom:8px}textarea{width:100%;resize:vertical;min-height:92px}.actions{display:flex;gap:10px;margin-top:10px}.footnote{margin-top:22px}`;

function bootMobileConsole() {
  type Provider = { id: string; model: string; configured: boolean; health: { state: string; circuitState: string } };
  const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const connection = element("connection");
  const readiness = element("readiness");
  const activity = element("activity");
  const providerSelect = element<HTMLSelectElement>("provider");
  const send = element<HTMLButtonElement>("send");
  const stop = element<HTMLButtonElement>("stop");
  const logout = element<HTMLButtonElement>("logout");
  const refresh = element<HTMLButtonElement>("refresh");
  const message = element<HTMLTextAreaElement>("message");
  const transcript = element("transcript");
  let csrfToken = "";
  let available = false;
  let active: AbortController | null = null;
  let checking = false;
  let signedOut = false;
  let checkController: AbortController | null = null;
  const history: { role: "user" | "assistant"; content: string }[] = [];

  function controls() {
    send.disabled = signedOut || !available || !!active || !navigator.onLine;
    stop.disabled = signedOut || !active;
    logout.disabled = signedOut || !csrfToken || !!active;
    providerSelect.disabled = signedOut || !!active || !available;
    refresh.disabled = signedOut || checking || !!active;
  }

  function code(error: unknown): string {
    return error instanceof Error && /^[A-Z0-9_]{1,80}$/.test(error.message)
      ? error.message : "KONEKSI_GAGAL";
  }

  async function json(path: string, signal: AbortSignal) {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", signal });
    if (!response.ok) throw new Error(response.status === 401 ? "SESI_BERAKHIR" : "SERVER_TIDAK_TERSEDIA");
    return response.json();
  }

  async function checkConnection() {
    if (signedOut || checking || active) return;
    checking = true;
    available = false;
    connection.textContent = "Memeriksa koneksi…";
    controls();
    const controller = new AbortController();
    checkController = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      if (!navigator.onLine) throw new Error("PERANGKAT_OFFLINE");
      const [me, health, result] = await Promise.all([
        json("/api/me", controller.signal), json("/health", controller.signal), json("/api/ai/providers", controller.signal)
      ]);
      if (signedOut) return;
      if (me.authenticated !== true || typeof me.csrfToken !== "string" || !me.csrfToken) throw new Error("SESI_BERAKHIR");
      if (health.ok !== true || health.service !== "nara-app") throw new Error("RUNTIME_TIDAK_SIAP");
      if (!Array.isArray(result.providers)) throw new Error("STATUS_PROVIDER_TIDAK_VALID");
      const providers: Provider[] = result.providers;
      if (providers.length > 20 || providers.some(p => !p || typeof p.id !== "string" || typeof p.model !== "string" || typeof p.configured !== "boolean" || !p.health || typeof p.health.state !== "string" || typeof p.health.circuitState !== "string")) throw new Error("STATUS_PROVIDER_TIDAK_VALID");
      csrfToken = me.csrfToken;
      void loadProviderSettings();
      element("owner").textContent = "Owner: " + String(me.displayName ?? "");
      const selected = providerSelect.value;
      providerSelect.replaceChildren(new Option("Otomatis", "auto"));
      const list = element("providers");
      list.replaceChildren();
      for (const p of providers) {
        const usable = p.configured && p.health.state !== "unavailable";
        const option = new Option(p.id + " · " + p.model, p.id);
        option.disabled = !usable;
        providerSelect.add(option);
        const row = document.createElement("li");
        row.textContent = p.id + " · " + p.model + " — " + (p.configured ? "dikonfigurasi / " + p.health.state + " / " + p.health.circuitState : "belum dikonfigurasi");
        list.append(row);
      }
      if (Array.from(providerSelect.options).some(o => o.value === selected && !o.disabled)) providerSelect.value = selected;
      available = providers.some(p => p.configured && p.health.state !== "unavailable");
      connection.textContent = "Server terhubung · sesi Owner aktif";
      readiness.textContent = available ? "AI Gateway tersedia untuk permintaan. Inferensi akan diverifikasi saat pesan dikirim." : "Server aktif, tetapi belum ada provider AI yang tersedia. Periksa konfigurasi provider di server.";
      activity.textContent = available ? "Siap mengirim pesan." : "Chat belum tersedia.";
    } catch (error) {
      controller.abort();
      if (signedOut) return;
      available = false;
      csrfToken = "";
      connection.textContent = "Tidak terhubung";
      readiness.textContent = "Pemeriksaan gagal: " + code(error) + ". Periksa koneksi atau buka kembali halaman untuk login Owner.";
      activity.textContent = "Chat dihentikan sampai koneksi terverifikasi.";
    } finally {
      clearTimeout(timeout);
      checking = false;
      if (checkController === controller) checkController = null;
      controls();
    }
  }

  async function loadProviderSettings() {
    const status = element("vault-status");
    const list = element("managed-providers");
    try {
      const response = await fetch("/api/ai/providers/config", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("PANEL_PROVIDER_TIDAK_TERSEDIA");
      const data = await response.json();
      status.textContent = data.vaultReady ? "Penyimpanan rahasia aktif · kunci hanya berada di server." : "Vault terkunci: server belum memiliki AI_PROVIDER_ENCRYPTION_KEY. Siapkan master key di environment server sebelum menyimpan API key.";
      list.replaceChildren();
      for (const item of data.providers) {
        const row = document.createElement("li");
        row.textContent = item.id + " · " + item.model + " — " + (item.configured ? (item.enabled ? "aktif" : "nonaktif") : "belum didaftarkan");
        if (item.configured) {
          const toggle = document.createElement("button");
          toggle.textContent = item.enabled ? "Nonaktifkan" : "Aktifkan";
          toggle.addEventListener("click", async () => {
            toggle.disabled = true;
            try {
              const response = await fetch("/api/ai/providers/" + encodeURIComponent(item.id) + "/enable", {
                method: "POST", credentials: "same-origin", cache: "no-store",
                headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
                body: JSON.stringify({ enabled: !item.enabled })
              });
              if (!response.ok) throw new Error("PROVIDER_UPDATE_FAILED");
              await loadProviderSettings();
              await checkConnection();
            } catch (error) { element("provider-message").textContent = "Perubahan gagal: " + code(error) + "."; }
          });
          const remove = document.createElement("button");
          remove.textContent = "Hapus";
          remove.addEventListener("click", async () => {
            remove.disabled = true;
            try {
              const response = await fetch("/api/ai/providers/" + encodeURIComponent(item.id), {
                method: "DELETE", credentials: "same-origin", cache: "no-store",
                headers: { "X-CSRF-Token": csrfToken }
              });
              if (!response.ok) throw new Error("PROVIDER_DELETE_FAILED");
              await loadProviderSettings();
              await checkConnection();
            } catch (error) { element("provider-message").textContent = "Penghapusan gagal: " + code(error) + "."; }
          });
          row.append(toggle, remove);
        }
        list.append(row);
      }
      element<HTMLButtonElement>("provider-save").disabled = !data.vaultReady || !csrfToken;
      const selected = data.providers.find((item: {id:string; configured:boolean; enabled:boolean}) => item.id === element<HTMLSelectElement>("managed-provider").value);
      element<HTMLButtonElement>("provider-test").disabled = !selected?.configured || !selected?.enabled || !csrfToken;
    } catch {
      status.textContent = "Panel provider tidak dapat dimuat. Periksa sesi Owner dan database.";
      element<HTMLButtonElement>("provider-save").disabled = true;
      element<HTMLButtonElement>("provider-test").disabled = true;
    }
  }
  const defaultModels: Record<string, string> = {
    openai: "gpt-6.2-astra", gemini: "gemini-3.8-flash", anthropic: "claude-sonnet-5-5",
    groq: "llama-3.3-70b-versatile", openrouter: "openai/gpt-oss-120b:free"
  };
  element<HTMLSelectElement>("managed-provider").addEventListener("change", () => {
    element<HTMLInputElement>("managed-model").value = defaultModels[element<HTMLSelectElement>("managed-provider").value] ?? "";
  });
  element<HTMLInputElement>("managed-model").value = defaultModels.openai ?? "";
  element<HTMLFormElement>("provider-config").addEventListener("submit", async event => {
    event.preventDefault();
    if (!csrfToken || signedOut) return;
    const save = element<HTMLButtonElement>("provider-save");
    save.disabled = true;
    element("provider-message").textContent = "Menyimpan konfigurasi terenkripsi…";
    try {
      const response = await fetch("/api/ai/providers/config", {
        method: "PUT", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          id: element<HTMLSelectElement>("managed-provider").value,
          model: element<HTMLInputElement>("managed-model").value.trim(),
          apiKey: element<HTMLInputElement>("managed-key").value,
          enabled: element<HTMLInputElement>("managed-enabled").checked
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "PROVIDER_SAVE_FAILED");
      element<HTMLInputElement>("managed-key").value = "";
      element("provider-message").textContent = "Provider berhasil disimpan. Kunci rahasia telah dibersihkan dari formulir.";
      await loadProviderSettings();
      await checkConnection();
    } catch (error) {
      element("provider-message").textContent = "Penyimpanan gagal: " + code(error) + ".";
    } finally { save.disabled = !csrfToken || signedOut; }
  });

  element<HTMLButtonElement>("provider-test").addEventListener("click", async () => {
    const id = element<HTMLSelectElement>("managed-provider").value;
    const button = element<HTMLButtonElement>("provider-test");
    button.disabled = true;
    element("provider-message").textContent = "Mengirim permintaan uji singkat ke provider (dapat memakai kuota API)…";
    try {
      const response = await fetch("/api/ai/providers/" + encodeURIComponent(id) + "/test", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: "{}"
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error(result.error || "PROVIDER_TEST_FAILED");
      element("provider-message").textContent = "UJI BERHASIL · " + result.provider + " · " + result.model;
    } catch (error) {
      element("provider-message").textContent = "Uji gagal: " + code(error) + ".";
    } finally { button.disabled = signedOut || !csrfToken; }
  });

  function bubble(role: "user" | "assistant", text: string) {
    const container = document.createElement("article");
    container.className = "bubble " + role;
    const label = document.createElement("small");
    label.textContent = role === "user" ? "Anda" : "NARA";
    const content = document.createElement("span");
    content.textContent = text;
    container.append(label, content);
    transcript.append(container);
    while (transcript.children.length > 24) transcript.firstElementChild?.remove();
    return { container, label, content };
  }

  element<HTMLFormElement>("chat").addEventListener("submit", async event => {
    event.preventDefault();
    const prompt = message.value.trim();
    if (!prompt || prompt.length > 12_000 || !available || active || !csrfToken) return;
    const controller = new AbortController();
    active = controller;
    controls();
    bubble("user", prompt);
    const reply = bubble("assistant", "");
    message.value = "";
    activity.textContent = "Menghubungkan stream…";
    let text = "";
    let completed = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let idle = setTimeout(() => controller.abort(), 45_000);
    const deadline = setTimeout(() => controller.abort(), 180_000);
    try {
      const response = await fetch("/api/ai/stream", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ message: prompt, history: history.slice(-12), provider: providerSelect.value })
      });
      if (!response.ok) throw new Error(response.status === 401 ? "SESI_BERAKHIR" : "AI_HTTP_" + response.status);
      if (!response.headers.get("content-type")?.startsWith("text/event-stream") || !response.body) throw new Error("AI_STREAM_TIDAK_TERSEDIA");
      const parser = createMobileStreamParser(({ event: kind, data }) => {
        if (kind === "provider") reply.label.textContent = "NARA · " + data.id + " / " + data.model;
        if (kind === "delta") {
          text += data.text as string;
          reply.content.textContent = text;
          activity.textContent = "Menerima jawaban langsung…";
        }
        if (kind === "done") reply.label.textContent = "NARA · " + data.provider + " / " + data.model;
      });
      reader = response.body.getReader();
      while (true) {
        const chunk = await reader.read();
        if (controller.signal.aborted) throw new Error("AI_STREAM_ABORTED");
        if (chunk.done) break;
        clearTimeout(idle);
        idle = setTimeout(() => controller.abort(), 45_000);
        parser.push(chunk.value);
      }
      parser.finish();
      completed = true;
      history.push({ role: "user", content: prompt.slice(0, 8_000) }, { role: "assistant", content: text.slice(0, 8_000) });
      while (history.length > 12) history.shift();
      activity.textContent = "Jawaban selesai · stream terverifikasi.";
    } catch (error) {
      controller.abort();
      reply.container.classList.add("incomplete");
      reply.label.textContent += " · tidak selesai";
      if (!text) reply.content.textContent = "Belum ada jawaban yang selesai diterima.";
      activity.textContent = "Jawaban tidak selesai: " + (code(error) === "KONEKSI_GAGAL" ? "stream terputus, dihentikan, atau melewati batas waktu" : code(error)) + ".";
      available = false;
      connection.textContent = "Koneksi perlu diperiksa kembali";
      readiness.textContent = "Tekan Periksa koneksi sebelum mengirim pesan berikutnya.";
    } finally {
      clearTimeout(idle);
      clearTimeout(deadline);
      if (!completed) await reader?.cancel().catch(() => {});
      reader?.releaseLock();
      active = null;
      controls();
    }
  });

  stop.addEventListener("click", () => active?.abort());
  refresh.addEventListener("click", () => void checkConnection());
  logout.addEventListener("click", async () => {
    if (!csrfToken || active) return;
    logout.disabled = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch("/logout", { method: "POST", credentials: "same-origin", signal: controller.signal, headers: { "X-CSRF-Token": csrfToken } });
      if (response.status !== 204) throw new Error("LOGOUT_GAGAL");
      signedOut = true;
      checkController?.abort();
      checkController = null;
      csrfToken = "";
      available = false;
      history.length = 0;
      element<HTMLInputElement>("managed-key").value = "";
      element<HTMLButtonElement>("provider-save").disabled = true;
      element<HTMLButtonElement>("provider-test").disabled = true;
      element<HTMLSelectElement>("managed-provider").disabled = true;
      element<HTMLInputElement>("managed-model").disabled = true;
      element<HTMLInputElement>("managed-key").disabled = true;
      element<HTMLInputElement>("managed-enabled").disabled = true;
      message.value = "";
      message.disabled = true;
      providerSelect.replaceChildren(new Option("Sesi ditutup", ""));
      element("providers").replaceChildren();
      element("owner").textContent = "Sesi Owner ditutup";
      connection.textContent = "Anda sudah keluar";
      readiness.textContent = "Sesi NARA telah ditutup. Halaman ini tidak akan memulai login otomatis. Tutup penampil runtime untuk menyelesaikan.";
      activity.textContent = "Keluar berhasil. Percakapan lokal pada halaman ini telah dibersihkan.";
      transcript.replaceChildren();
      const notice = document.createElement("p");
      notice.className = "intro";
      notice.textContent = "Sesi NARA ditutup. Tutup penampil ini; buka kembali dari aplikasi hanya ketika Anda siap memulai sesi baru.";
      transcript.append(notice);
      logout.hidden = true;
    } catch (error) {
      activity.textContent = "Keluar gagal: " + code(error) + ".";
    } finally {
      clearTimeout(timeout);
      controls();
    }
  });
  window.addEventListener("offline", () => {
    if (signedOut) return;
    active?.abort();
    available = false;
    connection.textContent = "Perangkat offline";
    readiness.textContent = "Sambungkan jaringan lalu periksa koneksi.";
    controls();
  });
  window.addEventListener("online", () => { if (!signedOut) void checkConnection(); });
  window.addEventListener("pagehide", () => active?.abort());
  setInterval(() => { if (!signedOut && !active && !document.hidden) void checkConnection(); }, 30_000);
  void checkConnection();
}

/** External same-origin JS works with Helmet's script-src 'self'. */
export function mobileConsoleScript(): string {
  // tsx preserves local function names with this esbuild helper in dev mode.
  // tsc does not need it; including the self-contained helper supports both.
  const nameHelper = "const __name = (fn, name) => Object.defineProperty(fn, 'name', { value: name, configurable: true });\n";
  return nameHelper + createMobileStreamParser.toString() + ";\n(" + bootMobileConsole.toString() + ")();";
}
