export class CodingAgent {
  constructor({ provider, projects, permissions }) {
    this.provider = provider;
    this.projects = projects;
    this.permissions = permissions;
  }
  async generate({ project, path, task }) {
    if (!this.provider.configured) return { available: false, reason: "Model belum dikonfigurasi. Isi HUMANALE_LLM_ENDPOINT, HUMANALE_LLM_MODEL, dan HUMANALE_LLM_API_KEY." };
    if (!project || !path || !task) throw new Error("project, path, dan task wajib diisi.");
    const existing = await this.projects.readFile(project, path).catch(() => null);
    const content = await this.provider.complete([
      { role: "system", content: "Anda adalah coding agent HumanALE. Hasilkan hanya isi file yang diminta, tanpa markdown fence atau penjelasan. Jangan mengklaim menjalankan test. Ikuti instruksi tugas dan pertahankan konteks file lama jika tersedia." },
      { role: "user", content: JSON.stringify({ project, path, task, existingFile: existing?.content || null }) }
    ]);
    if (!content || Buffer.byteLength(content, "utf8") > 1_000_000) throw new Error("Model tidak menghasilkan file yang valid atau hasil terlalu besar.");
    return { available: true, requiresConfirmation: true, action: "apply-generated-file", project, path, content, bytes: Buffer.byteLength(content, "utf8") };
  }
  async apply(draft, { confirmed = false } = {}) {
    if (!draft?.project || !draft?.path || typeof draft?.content !== "string") throw new Error("Draft coding tidak valid.");
    return this.permissions.invoke("project.file.write", { project: draft.project, path: draft.path, content: draft.content }, { confirmed });
  }
}
