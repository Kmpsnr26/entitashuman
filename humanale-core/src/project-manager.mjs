import fs from "node:fs/promises";
import path from "node:path";

function safeName(value) {
  const name = String(value || "").trim().replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!name || name === "." || name === "..") throw new Error("Nama proyek tidak valid.");
  return name.slice(0, 64);
}

export class ProjectManager {
  constructor(workspace) { this.workspace = path.resolve(workspace); }
  async init() { await fs.mkdir(this.workspace, { recursive: true }); }
  async list() {
    await this.init();
    const entries = await fs.readdir(this.workspace, { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory()).map(entry => ({ name: entry.name, path: path.join(this.workspace, entry.name) }));
  }
  async create(name, description = "", { confirm = false } = {}) {
    if (!confirm) return { requiresConfirmation: true, action: "project.create", name: safeName(name), description: String(description).slice(0, 1000) };
    await this.init();
    const clean = safeName(name);
    const target = path.resolve(this.workspace, clean);
    if (path.dirname(target) !== this.workspace) throw new Error("Lokasi proyek di luar workspace ditolak.");
    await fs.mkdir(target, { recursive: false });
    const readme = "# " + clean + "\\n\\n" + String(description).slice(0, 1000) + "\\n";
    await fs.writeFile(path.join(target, "README.md"), readme, { flag: "wx" });
    return { created: true, name: clean, path: target };
  }
}
