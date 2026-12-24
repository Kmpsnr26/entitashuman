import path from "node:path";
import { randomUUID } from "node:crypto";
import { HumanALECore } from "../humanale-core/src/runtime.mjs";

const CONFIRMATION_TTL_MS = 60_000;
const MAX_PENDING_CONFIRMATIONS = 32;

export async function createHumanALECoreBridge({
  userDataPath,
  env = process.env,
  now = () => Date.now(),
  confirmationTtlMs = CONFIRMATION_TTL_MS
} = {}) {
  if (!userDataPath) throw new TypeError("userDataPath wajib diisi.");
  if (typeof now !== "function") throw new TypeError("Clock Core tidak valid.");

  const root = path.join(path.resolve(userDataPath), "humanale-core");
  const core = new HumanALECore({
    memoryFile: path.join(root, "memory", "conversations.jsonl"),
    workspace: path.join(root, "projects"),
    provider: {
      endpoint: String(env.HUMANALE_LLM_ENDPOINT || ""),
      model: String(env.HUMANALE_LLM_MODEL || ""),
      apiKey: String(env.HUMANALE_LLM_API_KEY || "")
    }
  });
  await core.initialize();

  const pendingConfirmations = new Map();
  const ttl = Math.max(5_000, Math.min(5 * 60_000, Number(confirmationTtlMs) || CONFIRMATION_TTL_MS));
  const session = value => {
    const id = String(value || "desktop").trim();
    return id.slice(0, 120) || "desktop";
  };
  const cleanupConfirmations = () => {
    const timestamp = now();
    for (const [token, item] of pendingConfirmations) {
      if (item.expiresAt <= timestamp) pendingConfirmations.delete(token);
    }
    while (pendingConfirmations.size >= MAX_PENDING_CONFIRMATIONS) {
      const oldest = pendingConfirmations.keys().next().value;
      if (!oldest) break;
      pendingConfirmations.delete(oldest);
    }
  };

  return Object.freeze({
    status: () => core.status(),
    chat: async (message, sessionId = "desktop") => {
      const text = String(message || "").trim();
      if (!text || text.length > 12000) throw new Error("Pesan wajib diisi dan maksimal 12.000 karakter.");
      return core.chat(text, session(sessionId));
    },
    agents: () => core.agents.list(),
    projects: () => core.projects.list(),
    prepareProject: async (name, description = "", actor = "desktop") => {
      cleanupConfirmations();
      const preview = await core.projects.create(name, description);
      const token = randomUUID();
      const expiresAt = now() + ttl;
      pendingConfirmations.set(token, {
        actor: session(actor),
        name: preview.name,
        description: preview.description,
        expiresAt
      });
      return { ...preview, confirmationToken: token, expiresAt };
    },
    confirmProject: async (token, actor = "desktop") => {
      const key = String(token || "").trim();
      const pending = pendingConfirmations.get(key);
      if (!pending) throw new Error("Token konfirmasi proyek tidak valid atau sudah digunakan.");
      if (pending.actor !== session(actor)) throw new Error("Konfirmasi proyek terikat ke sesi Creator yang menyiapkannya.");
      pendingConfirmations.delete(key);
      if (pending.expiresAt <= now()) throw new Error("Konfirmasi proyek kedaluwarsa. Siapkan ulang proyek.");
      const result = await core.agents.run("project-manager", {
        action: "create",
        name: pending.name,
        description: pending.description,
        confirm: true
      });
      return result?.executed === true ? result.result : result;
    }
  });
}
