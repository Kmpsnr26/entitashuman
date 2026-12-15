import { MemoryStore } from "./memory-store.mjs";
import { ProjectManager } from "./project-manager.mjs";
import { AgentRegistry } from "./agent-registry.mjs";
import { ToolPermissionEngine } from "./tool-permission-engine.mjs";
import { TaskPlanner } from "./task-planner.mjs";
import { OpenAICompatibleProvider } from "./provider.mjs";

export class HumanALECore {
  constructor(config) {
    this.memory = new MemoryStore(config.memoryFile);
    this.projects = new ProjectManager(config.workspace);
    this.provider = new OpenAICompatibleProvider(config.provider);
    this.agents = new AgentRegistry();
    this.permissions = new ToolPermissionEngine();
    this.planner = new TaskPlanner();

    this.permissions.register({ id: "project.list", description: "Melihat daftar proyek", risk: "read", run: async () => this.projects.list() });
    this.permissions.register({ id: "project.create", description: "Membuat folder proyek dan README", risk: "write", run: async input => this.projects.create(input.name, input.description, { confirm: true }) });
    this.permissions.register({ id: "memory.search", description: "Mencari percakapan tersimpan", risk: "read", run: async input => this.memory.search(input.query || "") });

    this.agents.register({ id: "project-manager", description: "Melihat dan membuat proyek di workspace HumanALE.", run: async input => {
      const action = input?.action || "list";
      if (action === "list") return { projects: await this.projects.list() };
      if (action === "create") return this.permissions.invoke("project.create", input, { confirmed: input.confirm === true });
      throw new Error("Aksi project-manager tidak dikenal.");
    }});
    this.agents.register({ id: "memory", description: "Mencari dan membaca memori HumanALE.", run: async input => ({ memories: await this.memory.search(input?.query || "") }) });
    this.agents.register({ id: "task-agent", description: "Merencanakan dan menjalankan tugas melalui tool yang diizinkan.", run: async input => {
      if (input?.action === "plan") return this.planTask(input.request);
      if (input?.action === "execute") return this.executeTask(input.plan, { confirmed: input.confirm === true });
      throw new Error("Aksi task-agent harus plan atau execute.");
    }});
  }
  async initialize() { await this.projects.init(); }
  status() {
    return { name: "HumanALE Core", version: "0.2.0", mode: this.provider.configured ? "provider-connected" : "local-fallback", providerConfigured: this.provider.configured, agents: this.agents.list(), tools: this.permissions.list() };
  }
  planTask(request) {
    const plan = this.planner.plan(request);
    return { ...plan, steps: plan.steps.map(step => ({ ...step, permission: this.permissions.list().find(tool => tool.id === step.tool) || null })) };
  }
  async executeTask(plan, { confirmed = false } = {}) {
    if (!plan || !Array.isArray(plan.steps) || plan.steps.length > 10) throw new Error("Rencana tugas tidak valid.");
    const results = [];
    for (const step of plan.steps) {
      const result = await this.permissions.invoke(step.tool, step.input || {}, { confirmed });
      results.push(result);
      if (result.requiresConfirmation) return { taskId: plan.id, status: "awaiting-confirmation", results, remainingSteps: plan.steps.length - results.length };
    }
    return { taskId: plan.id, status: "completed", results };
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
    if (/proyek|project/.test(q)) return "Saya dapat merencanakan pengelolaan proyek. Kirim instruksi ke agent task-agent dengan action plan; perubahan proyek akan meminta konfirmasi.";
    if (/ingat|memori|memory/.test(q)) return "Memory Engine aktif. Saya menyimpan percakapan secara lokal dan dapat mencari riwayat melalui agent memory.";
    return "HumanALE Core aktif. Mesin percakapan lokal berjalan, tetapi model bahasa belum dikonfigurasi. Hubungkan endpoint model kompatibel OpenAI melalui HUMANALE_LLM_ENDPOINT, HUMANALE_LLM_MODEL, dan HUMANALE_LLM_API_KEY untuk penalaran bahasa penuh.";
  }
}
