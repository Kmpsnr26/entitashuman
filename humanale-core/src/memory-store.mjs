import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export class MemoryStore {
  constructor(file) { this.file = file; }
  async append(entry) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const row = { id: randomUUID(), createdAt: new Date().toISOString(), ...entry };
    await fs.appendFile(this.file, JSON.stringify(row) + "\n", "utf8");
    return row;
  }
  async recent(limit = 30) {
    try {
      const raw = await fs.readFile(this.file, "utf8");
      return raw.split("\n").filter(Boolean).slice(-Math.max(1, Math.min(limit, 200))).map(line => JSON.parse(line));
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }
  async search(query, limit = 10) {
    const terms = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    const rows = await this.recent(200);
    return rows.filter(row => terms.some(term => JSON.stringify(row).toLowerCase().includes(term))).slice(-limit);
  }
}
