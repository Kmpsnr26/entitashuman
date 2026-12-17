import { randomUUID } from "node:crypto";

export class TaskPlanner {
  plan(request) {
    const text = String(request || "").trim();
    if (!text) throw new Error("Instruksi tugas tidak boleh kosong.");
    const listMatch = text.match(/(?:lihat|tampilkan|daftar|list)\s+(?:semua\s+)?(?:proyek|project)/i);
    if (listMatch) return { id: randomUUID(), goal: text, steps: [{ tool: "project.list", input: {}, risk: "read" }], requiresConfirmation: false };
    const createMatch = text.match(/(?:buat|create|siapkan)\s+(?:proyek|project)\s+["']?([\w.-]+)["']?(?:\s*[:,-]?\s*(.*))?/i);
    if (createMatch) return { id: randomUUID(), goal: text, steps: [{ tool: "project.create", input: { name: createMatch[1], description: createMatch[2] || "" }, risk: "write" }], requiresConfirmation: true };
    const memoryMatch = text.match(/(?:cari|temukan|ingatkan)\s+(?:di\s+)?(?:memori|memory)\s+(.+)/i);
    if (memoryMatch) return { id: randomUUID(), goal: text, steps: [{ tool: "memory.search", input: { query: memoryMatch[1] }, risk: "read" }], requiresConfirmation: false };
    return { id: randomUUID(), goal: text, steps: [], requiresConfirmation: false, clarification: "Saya belum dapat memetakan instruksi ini ke tool yang tersedia. Jelaskan apakah Anda ingin melihat proyek, membuat proyek, atau mencari memori." };
  }
}
