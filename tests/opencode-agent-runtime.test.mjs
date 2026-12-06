import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {readFile} from "node:fs/promises";
import {
  agentDefinitions,
  assertOpenCodeProjectIsolation,
  buildOpenCodeAnalysisArgs,
  DeveloperAgentHub,
  parseOpenCodeJsonOutput
} from "../desktop/agent-hub.mjs";

test("OpenCode CLI is listed as a separate read-only Agent Hub entry", () => {
  const entry = agentDefinitions().find(agent => agent.id === "opencode");
  assert.ok(entry);
  assert.equal(entry.canRun, true);
  assert.match(entry.method, /read-only analysis/i);
});

test("OpenCode analysis argv selects the hardened planner and never auto-approves", () => {
  const args = buildOpenCodeAnalysisArgs("Review the sample project.");
  assert.deepEqual(args, [
    "run", "--standalone", "--pure", "--agent", "humanale-readonly-analyzer", "--format", "json",
    "Review the sample project."
  ]);
  assert.equal(args.includes("--auto"), false);
  assert.equal(args.includes("--yolo"), false);
  assert.throws(() => buildOpenCodeAnalysisArgs(""), /1–4000 karakter/);
  assert.throws(() => buildOpenCodeAnalysisArgs("x".repeat(4001)), /1–4000 karakter/);
});

test("OpenCode JSONL parser collects answer text and local session identity", () => {
  const output = [
    JSON.stringify({ type: "step_start", sessionID: "ses_fixture_123" }),
    JSON.stringify({ type: "text", sessionID: "ses_fixture_123", part: { text: "Temuan pertama." } }),
    "non-json diagnostic lines are ignored",
    JSON.stringify({ type: "text", sessionID: "ses_fixture_123", part: { text: "Temuan kedua." } }),
    JSON.stringify({ type: "step_finish", sessionID: "ses_fixture_123", part: { reason: "stop" } })
  ].join("\n");
  assert.deepEqual(parseOpenCodeJsonOutput(output), {
    text: "Temuan pertama.\nTemuan kedua.",
    failure: false,
    sessionID: "ses_fixture_123"
  });
});

test("OpenCode JSONL parser fails closed on explicit error or missing text", () => {
  const error = parseOpenCodeJsonOutput(JSON.stringify({
    type: "error",
    error: { name: "ProviderAuthError" }
  }));
  assert.equal(error.failure, true);
  assert.equal(error.text, "");
  assert.equal(parseOpenCodeJsonOutput('{"type":"step_start"}').failure, true);
});

test("OpenCode refuses project plugins and project plugin declarations before launching the server", async () => {
  const runner = await readFile(new URL("../desktop/agent-hub.mjs", import.meta.url), "utf8");
  assert.match(runner, /OPENCODE_DISABLE_PROJECT_CONFIG:'1'/);
  assert.match(runner, /OPENCODE_DISABLE_EXTERNAL_SKILLS:'1'/);
  assert.match(runner, /OPENCODE_PURE:'1'/);
  const root = await mkdtemp(join(tmpdir(), "humanale-opencode-isolation-"));
  try {
    assert.equal(await assertOpenCodeProjectIsolation(root), true);
    await mkdir(join(root, ".opencode", "plugins"), { recursive: true });
    await assert.rejects(
      () => assertOpenCodeProjectIsolation(root),
      /checkout memiliki plugin lokal/
    );
    await rm(join(root, ".opencode", "plugins"), { recursive: true, force: true });
    await writeFile(join(root, ".opencode", "opencode.jsonc"), JSON.stringify({ plugins: ["./local-plugin"] }));
    await assert.rejects(
      () => assertOpenCodeProjectIsolation(root),
      /konfigurasi proyek mendaftarkan plugin eksternal/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("OpenCode backend rejects missing consent and all work-mode attempts before spawning", async () => {
  const hub = new DeveloperAgentHub();
  await assert.rejects(
    () => hub.run({ id: "opencode", prompt: "Review", mode: "analyze" }),
    /persetujuan eksplisit per tugas/
  );
  await assert.rejects(
    () => hub.run({ id: "opencode", prompt: "Edit", mode: "work", allowExternalData: true }),
    /OpenCode hanya tersedia untuk Analisis read-only/
  );
  await assert.rejects(
    () => hub.run({
      id: "opencode", prompt: "Review", mode: "analyze", allowExternalData: true,
      memoryContext: { target: "agent", text: "PRIVATE-HUMANALE-MEMORY" }
    }),
    /OpenCode tidak menerima memory context HumanALE/
  );
  assert.equal(hub.pending, false);
});
