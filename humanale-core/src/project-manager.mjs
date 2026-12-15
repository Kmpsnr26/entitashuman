import fs from "node:fs/promises";
import path from "node:path";

function safeName(value) {
  const name = String(value || "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name) || name === "." || name === "..") {
    throw new Error("Nama proyek tidak valid. Gunakan huruf, angka, titik, garis bawah, atau tanda hubung.");
  }
  return name;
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
    const clean = safeName(name);
    if (!confirm) return { requiresConfirmation: true, action: "project.create", name: clean, description: String(description).slice(0, 1000) };
    await this.init();
    const target = path.resolve(this.workspace, clean);
    if (path.dirname(target) !== this.workspace) throw new Error("Lokasi proyek di luar workspace ditolak.");
    await fs.mkdir(target, { recursive: false });
    const readme = "# " + clean + "\n\n" + String(description).slice(0, 1000) + "\n";
    await fs.writeFile(path.join(target, "README.md"), readme, { flag: "wx" });
    return { created: true, name: clean, path: target };
  }
}
