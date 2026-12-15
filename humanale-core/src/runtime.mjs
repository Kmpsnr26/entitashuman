import { MemoryStore } from "./memory-store.mjs";
import { ProjectManager } from "./project-manager.mjs";
import { AgentRegistry } from "./agent-registry.mjs";
import { OpenAICompatibleProvider } from "./provider.mjs";

export class HumanALECore {
  constructor(config) {
    this.memory = new MemoryStore(config.memoryFile);
    this.projects = new ProjectManager(config.workspace);
    this.provider = new OpenAICompatibleProvider(config.provider);
    this.agents = new AgentRegistry();
    this.agents.register({ id: "project-manager", description: "Melihat dan merencanakan pengelolaan proyek.", run: async (input) => {
      const action = input?.action || "list";
      if (action === "list") return { projects: await this.projects.list() };
      if (action === "create") return this.projects.create(input.name, input.description, { confirm: input.confirm === true });
      throw new Error("Aksi project-manager tidak dikenal.");
    }});
    this.agents.register({ id: "memory", description: "Mencari dan membaca memori HumanALE.", run: async (input) => ({ memories: await this.memory.search(input?.query || "") }) });
  }
  async initialize() { await this.projects.init(); }
  status() {
    return { name: "HumanALE Core", version: "0.1.0", mode: this.provider.configured ? "provider-connected" : "local-fallback", providerConfigured: this.provider.configured, agents: this.agents.list() };
  }
  async chat(message, sessionId = "default") {
    const text = String(message || "").trim();
    if (!text) throw new Error("Pesan tidak boleh kosong.");
    const history = await this.memory.recent(12);
    let answer;
    if (this.provider.configured) {
      answer = await this.provider.complete([
        { role: "system", content: "Anda adalah HumanALE, asisten AI mandiri. Jawab dalam bahasa pengguna. Jangan mengaku telah mengubah file atau menjalankan perintah jika belum memakai tool yang diizinkan. Minta konfirmasi sebelum perubahan proyek." },
        ...history.filter(row => row.sessionId === sessionId).slice(-8).flatMap(row => [{ role: "user", content: row.user }, { role: "assistant", content: row.assistant }]),
        { role: "user", content: text }
      ]);
    }
    if (!answer) answer = this.#localReply(text);
    await this.memory.append({ sessionId, user: text, assistant: answer });
    return { answer, sessionId, mode: this.provider.configured ? "provider" : "local-fallback" };
  }
  #localReply(text) {
    const q = text.toLowerCase();
    if (/proyek|project/.test(q)) return "Saya siap mengelola proyek. Gunakan agent project-manager untuk melihat daftar proyek atau menyiapkan proyek baru. Pembuatan folder memerlukan konfirmasi eksplisit.";
    if (/ingat|memori|memory/.test(q)) return "Memory Engine aktif. Saya menyimpan percakapan secara lokal dan dapat mencari riwayat melalui agent memory.";
    return "HumanALE Core aktif. Mesin percakapan lokal berjalan, tetapi model bahasa belum dikonfigurasi. Hubungkan endpoint model yang kompatibel dengan OpenAI melalui HUMANALE_LLM_ENDPOINT, HUMANALE_LLM_MODEL, dan HUMANALE_LLM_API_KEY untuk kemampuan penalaran bahasa penuh.";
  }
}
