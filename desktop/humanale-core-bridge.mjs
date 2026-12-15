import path from "node:path";
import { HumanALECore } from "../humanale-core/src/runtime.mjs";

export async function createHumanALECoreBridge({ userDataPath, env = process.env } = {}) {
  if (!userDataPath) throw new TypeError("userDataPath wajib diisi.");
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

  const session = value => {
    const id = String(value || "desktop").trim();
    return id.slice(0, 120) || "desktop";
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
    createProject: async (name, description, confirmed = false) => {
      const result = await core.agents.run("project-manager", { action: "create", name, description, confirm: confirmed === true });
      return result?.executed === true ? result.result : result;
    }
  });
}
