import path from "node:path";
import os from "node:os";

const root = process.env.HUMANALE_HOME || path.join(os.homedir(), ".humanale");
export const config = Object.freeze({
  host: process.env.HUMANALE_HOST || "127.0.0.1",
  port: Number(process.env.HUMANALE_PORT || 4317),
  root: path.resolve(root),
  workspace: path.resolve(process.env.HUMANALE_WORKSPACE || path.join(root, "projects")),
  memoryFile: path.join(root, "memory", "conversations.jsonl"),
  bridgeTokenFile: path.join(root, "secrets", "bridge.token"),
  provider: {
    endpoint: process.env.HUMANALE_LLM_ENDPOINT || "",
    model: process.env.HUMANALE_LLM_MODEL || "",
    apiKey: process.env.HUMANALE_LLM_API_KEY || ""
  }
});
