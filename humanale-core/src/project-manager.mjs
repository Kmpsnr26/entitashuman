import fs from "node:fs/promises";
import path from "node:path";

function safeName(value) {
  const name = String(value || "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name) || name === "." || name === "..") {
    throw new Error("Nama proyek tidak valid. Gunakan huruf, angka, titik, garis bawah, atau tanda hubung.");
  }
  return name;
}

function safeRelative(value = "") {
  const raw = String(value || "").trim();
  if (path.isAbsolute(raw) || raw.includes("\\") || raw.split("/").some(part => part === ".." || part === ".")) {
    throw new Error("Path file harus relatif dan tidak boleh keluar dari proyek.");
  }
  return raw;
}

export class ProjectManager {
  constructor(workspace) { this.workspace = path.resolve(workspace); }
  async init() { await fs.mkdir(this.workspace, { recursive: true }); }
  projectPath(name) { return path.resolve(this.workspace, safeName(name)); }
  filePath(project, relativePath = "") {
    const root = this.projectPath(project);
    const rel = safeRelative(relativePath);
    const target = path.resolve(root, rel || ".");
    if (target !== root && !target.startsWith(root + path.sep)) throw new Error("Path di luar proyek ditolak.");
    return { root, target };
  }
  async list() {
    await this.init();
    const entries = await fs.readdir(this.workspace, { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory()).map(entry => ({ name: entry.name, path: path.join(this.workspace, entry.name) }));
  }
  async create(name, description = "", { confirm = false } = {}) {
    const clean = safeName(name);
    if (!confirm) return { requiresConfirmation: true, action: "project.create", name: clean, description: String(description).slice(0, 1000) };
    await this.init();
    const target = this.projectPath(clean);
    if (path.dirname(target) !== this.workspace) throw new Error("Lokasi proyek di luar workspace ditolak.");
    await fs.mkdir(target, { recursive: false });
    const readme = "# " + clean + "\n\n" + String(description).slice(0, 1000) + "\n";
    await fs.writeFile(path.join(target, "README.md"), readme, { flag: "wx" });
    return { created: true, name: clean, path: target };
  }
  async listFiles(project, relativeDir = "") {
    const { target } = this.filePath(project, relativeDir);
    const entries = await fs.readdir(target, { withFileTypes: true });
    return entries.map(entry => ({ name: entry.name, type: entry.isDirectory() ? "directory" : "file" }));
  }
  async readFile(project, relativePath) {
    const { target } = this.filePath(project, relativePath);
    const stat = await fs.stat(target);
    if (!stat.isFile() || stat.size > 1_000_000) throw new Error("File tidak valid atau melebihi batas 1 MB.");
    return { path: relativePath, content: await fs.readFile(target, "utf8") };
  }
  async writeFile(project, relativePath, content, { confirm = false } = {}) {
    const { root, target } = this.filePath(project, relativePath);
    if (!relativePath || !String(relativePath).trim()) throw new Error("Path file wajib diisi.");
    const data = String(content ?? "");
    if (Buffer.byteLength(data, "utf8") > 1_000_000) throw new Error("Ukuran file melebihi batas 1 MB.");
    if (!confirm) return { requiresConfirmation: true, action: "project.file.write", project, path: relativePath, bytes: Buffer.byteLength(data, "utf8") };
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data, { encoding: "utf8", flag: "w" });
    return { written: true, project, path: relativePath, bytes: Buffer.byteLength(data, "utf8") };
  }
}
