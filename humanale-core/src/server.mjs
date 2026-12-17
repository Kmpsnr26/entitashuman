import http from "node:http";
import { config } from "./config.mjs";
import { HumanALECore } from "./runtime.mjs";
import { ensureBridgeToken, isAuthorized } from "./pairing.mjs";

const core = new HumanALECore(config);
const bridgeToken = await ensureBridgeToken(config.bridgeTokenFile);
await core.initialize();

const allowedOrigin = "http://127.0.0.1";
const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": allowedOrigin, "vary": "Origin", "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET,POST,OPTIONS" });
  res.end(JSON.stringify(body));
};
const readBody = req => new Promise((resolve, reject) => {
  let raw = "";
  req.on("data", chunk => {
    raw += chunk;
    if (raw.length > 1_000_000) { reject(new Error("Payload terlalu besar.")); req.destroy(); }
  });
  req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { reject(new Error("JSON tidak valid.")); } });
  req.on("error", reject);
});

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  try {
    const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true, ...core.status(), pairingRequired: true });
    if (!isAuthorized(req.headers.authorization, bridgeToken)) return send(res, 401, { error: "Unauthorized. Pasangkan Face menggunakan token HumanALE." });
    if (req.method === "GET" && url.pathname === "/agents") return send(res, 200, { agents: core.agents.list() });
    if (req.method === "GET" && url.pathname === "/tools") return send(res, 200, { tools: core.permissions.list() });
    if (req.method === "GET" && url.pathname === "/projects") return send(res, 200, { projects: await core.projects.list() });
    if (req.method === "GET" && url.pathname === "/memory") return send(res, 200, { memories: await core.memory.recent(Number(url.searchParams.get("limit") || 30)) });
    if (req.method === "POST" && url.pathname === "/chat") {
      const body = await readBody(req);
      return send(res, 200, await core.chat(body.message, body.sessionId));
    }
    if (req.method === "POST" && url.pathname === "/tasks/plan") {
      const body = await readBody(req);
      return send(res, 200, { plan: core.planTask(body.request) });
    }
    if (req.method === "POST" && url.pathname === "/tasks/execute") {
      const body = await readBody(req);
      return send(res, 200, { result: await core.executeTask(body.plan, { confirmed: body.confirm === true }) });
    }
    if (req.method === "POST" && url.pathname.startsWith("/agents/")) {
      const body = await readBody(req);
      const id = decodeURIComponent(url.pathname.slice("/agents/".length));
      return send(res, 200, { result: await core.agents.run(id, body.input || {}, { sessionId: body.sessionId || "default" }) });
    }
    return send(res, 404, { error: "Endpoint tidak ditemukan." });
  } catch (error) { return send(res, 400, { error: error.message || "Permintaan gagal." }); }
});
server.listen(config.port, config.host, () => console.log("HumanALE Core listening on http://" + config.host + ":" + config.port));
