import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm,readFile,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {
  agentDefinitions,
  buildOpenCodeReadonlyConfig,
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

test("OpenCode runtime profile protects secret paths and does not enable unscoped grep", async () => {
 const profile = JSON.parse(buildOpenCodeReadonlyConfig("humanale-readonly-test")).agents["humanale-readonly-test"];
 const rules = profile.permissions;
 const has = (action,resource,effect) => rules.some(rule => rule.action===action && rule.resource===resource && rule.effect===effect);
 assert.equal(has("grep","*","allow"),false);
 const staticProfile = await readFile(new URL("../.opencode/agents/humanale-readonly.md", import.meta.url), "utf8");
 for (const pattern of ["**/token.json","**/tokens.json","**/access_token.json","**/refresh_token.json","**/client_secret.json","**/client_secret_*.json","**/.kube/config","**/kubeconfig"]) {
  assert.match(staticProfile, new RegExp('resource: "' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\ assert.equal(has("grep","*","allow"),false);') + '"'));
 }

 for (const pattern of ["*.env","*.env.*","*.npmrc","*.pypirc","*.netrc","*.pem","*.key","*.p8","*.p12","*.pfx","*.crt","*.asc","*.gpg","*.jks","*.keystore","*.kdbx","*credentials*","*secret*",".git/*",".git-credentials",".ssh/*",".aws/*",".azure/*",".config/gcloud/*",".docker/config.json","id_rsa*","id_ed25519*","key.properties","**/key.properties","signing.properties","**/signing.properties","keystore.properties","**/keystore.properties","*signing*.properties","**/*signing*.properties","*service-account*.json","**/*service-account*.json","*serviceaccount*.json","**/*serviceaccount*.json","*firebase-adminsdk*.json","**/*firebase-adminsdk*.json","**/token.json","**/tokens.json","**/access_token.json","**/refresh_token.json","**/client_secret.json","**/client_secret_*.json","**/.kube/config","**/kubeconfig"]) {
  assert.equal(has("read",pattern,"deny"),true,pattern);
  assert.equal(has("glob",pattern,"deny"),true,pattern);
 }
 assert.equal(has("read","*.env.example","allow"),true);
 for (const action of ["external_directory","edit","shell","subagent","webfetch","websearch"]) {
  assert.equal(has(action,"*","deny"),true,action);
 }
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

test("OpenCode project isolation rejects symlinked configuration and plugin roots", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "humanale-opencode-symlink-root-"));
  const outside = await mkdtemp(join(tmpdir(), "humanale-opencode-symlink-outside-"));
  try {
    await mkdir(join(root, ".opencode"), { recursive: true });
    const externalConfig = join(outside, "opencode.jsonc");
    await writeFile(externalConfig, JSON.stringify({ plugins: ["./untrusted-plugin"] }));
    const configLink = join(root, ".opencode", "opencode.jsonc");
    try {
      await symlink(externalConfig, configLink, "file");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
        t.skip("File symlinks are unavailable in this environment.");
        return;
      }
      throw error;
    }
    await assert.rejects(
      () => assertOpenCodeProjectIsolation(root),
      /konfigurasi proyek menggunakan symlink/
    );
    await rm(configLink, { force: true });
    await rm(join(root, ".opencode"), { recursive: true, force: true });
    try {
      await symlink(outside, join(root, ".opencode"), "dir");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
        t.skip("Directory symlinks are unavailable in this environment.");
        return;
      }
      throw error;
    }
    await assert.rejects(
      () => assertOpenCodeProjectIsolation(root),
      /symlink/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("OpenCode backend rejects missing consent and all work-mode attempts before spawning", async () => {
  let spawned = 0;
  const hub = new DeveloperAgentHub({ beforeExecutorSpawn: () => { spawned += 1; } });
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
  assert.equal(spawned, 0);
});
