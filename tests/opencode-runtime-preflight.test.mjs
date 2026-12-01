import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildRuntimeReport,
  classifyCommandResult,
  inspectAssetInventory,
} from "../scripts/opencode/runtime-preflight.mjs";

function makeRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "humanale-opencode-preflight-"));
}

function writeFile(root, relativePath, content = "fixture\n") {
  const target = path.join(root, ...relativePath.split("/"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  return target;
}

function writeManifest(root, agents, skills, extra = {}) {
  writeFile(
    root,
    "integrations/opencode/user-assets-manifest.json",
    JSON.stringify({
      schemaVersion: 1,
      agents,
      skills,
      runtimeStatus: "assets-imported-runtime-adapter-pending",
      ...extra,
    })
  );
}

test("missing OpenCode manifest is reported without treating assets as installed", () => {
  const root = makeRoot();
  try {
    const report = inspectAssetInventory(root);
    assert.equal(report.state, "not_imported");
    assert.equal(report.complete, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("asset inventory counts only regular files under approved project paths", () => {
  const root = makeRoot();
  try {
    const agents = [{ id: "orchestrator", path: ".opencode/agents/orchestrator.md" }];
    const skills = [{ id: "testing", path: ".opencode/skills/testing/SKILL.md" }];
    writeFile(root, agents[0].path);
    writeFile(root, skills[0].path);
    writeManifest(root, agents, skills);

    const report = inspectAssetInventory(root);
    assert.equal(report.state, "assets_present");
    assert.equal(report.agents.present, 1);
    assert.equal(report.skills.present, 1);
    assert.equal(report.complete, true);
    assert.equal(report.runtimeStatus, "assets-imported-runtime-adapter-pending");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("asset inventory rejects traversal, duplicate IDs, and missing files", () => {
  const root = makeRoot();
  try {
    const agents = [
      { id: "planner", path: "../outside.md" },
      { id: "planner", path: ".opencode/agents/missing.md" },
    ];
    const skills = [{ id: "testing", path: ".opencode/skills/testing/SKILL.md" }];
    writeManifest(root, agents, skills);

    const report = inspectAssetInventory(root);
    assert.equal(report.state, "assets_incomplete");
    assert.equal(report.agents.unsafe, 1);
    assert.equal(report.agents.missing, 1);
    assert.equal(report.agents.duplicateIds, 1);
    assert.equal(report.complete, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("asset inventory refuses a symlinked manifest", (t) => {
  const root = makeRoot();
  const outside = writeFile(root, "outside.json", JSON.stringify({ agents: [], skills: [] }));
  const manifestPath = path.join(root, "integrations", "opencode", "user-assets-manifest.json");
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

  try {
    fs.symlinkSync(outside, manifestPath, process.platform === "win32" ? "file" : undefined);
  } catch (error) {
    fs.rmSync(root, { recursive: true, force: true });
    if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
      t.skip("File symlinks are unavailable in this environment.");
      return;
    }
    throw error;
  }

  try {
    const report = inspectAssetInventory(root);
    assert.equal(report.state, "unsafe_or_unreadable");
    assert.equal(report.manifest, "unsafe");
    assert.equal(report.complete, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("command results are classified without exposing raw output or error text", () => {
  assert.deepEqual(classifyCommandResult({ status: 0, stdout: "secret output" }), {
    state: "command_succeeded",
  });
  assert.deepEqual(classifyCommandResult({ error: { code: "ENOENT", message: "private path" } }), {
    state: "not_found",
    errorCode: "ENOENT",
  });
  assert.deepEqual(classifyCommandResult({ error: { code: "ETIMEDOUT" }, signal: "SIGTERM" }), {
    state: "timeout",
    errorCode: "ETIMEDOUT",
  });
  assert.deepEqual(classifyCommandResult({ status: 7, stderr: "private diagnostic" }), {
    state: "command_failed",
    exitCode: 7,
  });
});

test("runtime report suppresses command output and never submits a model prompt", () => {
  const root = makeRoot();
  try {
    const agents = [{ id: "orchestrator", path: ".opencode/agents/orchestrator.md" }];
    const skills = [{ id: "testing", path: ".opencode/skills/testing/SKILL.md" }];
    writeFile(root, agents[0].path);
    writeFile(root, skills[0].path);
    writeManifest(root, agents, skills);

    const calls = [];
    const report = buildRuntimeReport({
      repositoryRoot: root,
      runCommand(args) {
        calls.push(args);
        return {
          status: 0,
          stdout: "v2.3.2\nPRIVATE_PROVIDER_RESPONSE_TOKEN",
          stderr: "PRIVATE_ERROR_TEXT",
        };
      },
    });

    assert.equal(report.cliAvailable, true);
    assert.equal(report.commandChecksSucceeded, true);
    assert.equal(report.modelPromptSubmitted, false);
    assert.equal(report.agentExecutionVerified, false);
    assert.equal(calls.length, 5);
    assert.equal(calls.some((args) => args[0] === "run"), false);
    const serialized = JSON.stringify(report);
    assert.doesNotMatch(serialized, /PRIVATE_PROVIDER_RESPONSE_TOKEN|PRIVATE_ERROR_TEXT/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("runtime report skips service commands when the CLI is absent", () => {
  const root = makeRoot();
  try {
    const calls = [];
    const report = buildRuntimeReport({
      repositoryRoot: root,
      runCommand(args) {
        calls.push(args);
        return { error: { code: "ENOENT" }, status: null };
      },
    });

    assert.deepEqual(calls, [["--version"]]);
    assert.equal(report.cliAvailable, false);
    assert.equal(report.checks.filter((check) => check.state === "skipped").length, 4);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("assets-only mode never invokes the OpenCode executable", () => {
  const root = makeRoot();
  try {
    const calls = [];
    const report = buildRuntimeReport({
      repositoryRoot: root,
      assetsOnly: true,
      runCommand(args) {
        calls.push(args);
        throw new Error("must not be called");
      },
    });

    assert.equal(report.mode, "assets_only");
    assert.deepEqual(report.checks, []);
    assert.deepEqual(calls, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
