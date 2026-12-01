#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const COMMANDS = [
  { id: "service_status", args: ["service", "status"], purpose: "OpenCode shared-service status command" },
  { id: "agent_inventory", args: ["debug", "agents"], purpose: "OpenCode agent-discovery command" },
  { id: "provider_inventory", args: ["auth", "list", "--format", "json"], purpose: "Provider-auth inventory command (credential output is suppressed)" },
  { id: "mcp_inventory", args: ["mcp", "list"], purpose: "MCP inventory command (no tool is invoked)" },
];
const MANIFEST_PATH = "integrations/opencode/user-assets-manifest.json";

function isSafeRelativePath(relativePath, kind) {
  if (
    typeof relativePath !== "string" ||
    relativePath.length === 0 ||
    relativePath.includes("\\") ||
    path.posix.isAbsolute(relativePath) ||
    path.posix.normalize(relativePath) !== relativePath
  ) return false;

  const segments = relativePath.split("/");
  if (segments.includes("..") || segments.includes(".")) return false;
  if (kind === "agent") {
    return relativePath.startsWith(".opencode/agents/") && relativePath.endsWith(".md");
  }
  if (kind === "skill") {
    return relativePath.startsWith(".opencode/skills/") && relativePath.endsWith("/SKILL.md");
  }
  return false;
}

function inspectRegularFile(root, relativePath) {
  let current = root;
  const segments = relativePath.split("/");
  for (let index = 0; index < segments.length; index += 1) {
    current = path.join(current, segments[index]);
    let info;
    try {
      info = fs.lstatSync(current);
    } catch (error) {
      if (error && error.code === "ENOENT") return "missing";
      return "unreadable";
    }
    if (info.isSymbolicLink()) return "unsafe";
    const isLast = index === segments.length - 1;
    if (!isLast && !info.isDirectory()) return "unsafe";
    if (isLast && !info.isFile()) return "unsafe";
  }
  return "present";
}

function inspectAssetGroup(root, entries, kind) {
  const ids = new Set();
  const paths = new Set();
  const counts = { expected: entries.length, present: 0, missing: 0, unsafe: 0, unreadable: 0 };
  let duplicateIds = 0;
  let duplicatePaths = 0;

  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !entry.id.trim()) {
      counts.unsafe += 1;
      continue;
    }
    if (ids.has(entry.id)) duplicateIds += 1;
    ids.add(entry.id);

    if (!isSafeRelativePath(entry.path, kind) || paths.has(entry.path)) {
      if (paths.has(entry.path)) duplicatePaths += 1;
      counts.unsafe += 1;
      continue;
    }
    paths.add(entry.path);
    const state = inspectRegularFile(root, entry.path);
    counts[state] += 1;
  }

  return {
    ...counts,
    uniqueIds: ids.size,
    duplicateIds,
    duplicatePaths,
    complete:
      counts.present === counts.expected &&
      counts.missing === 0 &&
      counts.unsafe === 0 &&
      counts.unreadable === 0 &&
      duplicateIds === 0 &&
      duplicatePaths === 0,
  };
}

export function inspectAssetInventory(repositoryRoot) {
  const root = path.resolve(repositoryRoot);
  const manifestState = inspectRegularFile(root, MANIFEST_PATH);
  if (manifestState !== "present") {
    return {
      state: manifestState === "missing" ? "not_imported" : "unsafe_or_unreadable",
      manifest: manifestState,
      agents: null,
      skills: null,
      runtimeStatus: "unknown",
      complete: false,
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(root, MANIFEST_PATH), "utf8"));
  } catch {
    return {
      state: "invalid_manifest",
      manifest: "invalid",
      agents: null,
      skills: null,
      runtimeStatus: "unknown",
      complete: false,
    };
  }

  if (
    !manifest ||
    !Array.isArray(manifest.agents) ||
    !Array.isArray(manifest.skills) ||
    manifest.agents.length === 0 ||
    manifest.skills.length === 0
  ) {
    return {
      state: "invalid_manifest",
      manifest: "invalid",
      agents: null,
      skills: null,
      runtimeStatus: "unknown",
      complete: false,
    };
  }

  const agents = inspectAssetGroup(root, manifest.agents, "agent");
  const skills = inspectAssetGroup(root, manifest.skills, "skill");
  const complete = agents.complete && skills.complete;

  return {
    state: complete ? "assets_present" : "assets_incomplete",
    manifest: "valid",
    agents,
    skills,
    runtimeStatus:
      typeof manifest.runtimeStatus === "string" ? manifest.runtimeStatus : "not_recorded",
    complete,
  };
}

export function classifyCommandResult(result) {
  if (result?.error?.code === "ENOENT") return { state: "not_found", errorCode: "ENOENT" };
  if (result?.error?.code === "ETIMEDOUT" || result?.signal === "SIGTERM") {
    return { state: "timeout", errorCode: result?.error?.code ?? null };
  }
  if (result?.error?.code) return { state: "error", errorCode: result.error.code };
  if (result?.status === 0) return { state: "command_succeeded" };
  return {
    state: "command_failed",
    exitCode: Number.isInteger(result?.status) ? result.status : null,
  };
}

function defaultCommandRunner(args, cwd) {
  // Arguments are fixed in this file; no shell text comes from user input.
  // Windows needs shell resolution for the npm-installed opencode.cmd shim.
  return spawnSync("opencode", args, {
    cwd,
    encoding: "utf8",
    timeout: 15000,
    maxBuffer: 256 * 1024,
    windowsHide: true,
    shell: process.platform === "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function getVersion(result) {
  const output = String(result?.stdout ?? "");
  const match = output.match(/\b(v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\b/);
  return match ? match[1] : "unparsed";
}

export function buildRuntimeReport({
  repositoryRoot = process.cwd(),
  runCommand = defaultCommandRunner,
  assetsOnly = false,
} = {}) {
  const assets = inspectAssetInventory(repositoryRoot);
  const checks = [];
  let cliState = "not_checked";

  if (!assetsOnly) {
    const versionResult = runCommand(["--version"], repositoryRoot);
    const versionCheck = classifyCommandResult(versionResult);
    cliState = versionCheck.state;
    checks.push({
      id: "cli_version",
      purpose: "OpenCode CLI version command",
      ...versionCheck,
      version: versionCheck.state === "command_succeeded" ? getVersion(versionResult) : null,
    });

    if (versionCheck.state === "command_succeeded") {
      for (const command of COMMANDS) {
        const result = runCommand(command.args, repositoryRoot);
        checks.push({ id: command.id, purpose: command.purpose, ...classifyCommandResult(result) });
      }
    } else {
      for (const command of COMMANDS) {
        checks.push({
          id: command.id,
          purpose: command.purpose,
          state: "skipped",
          reason: "OpenCode CLI did not pass the version check.",
        });
      }
    }
  }

  const commandChecksSucceeded =
    checks.length > 0 && checks.every((check) => check.state === "command_succeeded");

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode: assetsOnly ? "assets_only" : "runtime_preflight",
    assets,
    checks,
    commandChecksSucceeded,
    modelPromptSubmitted: false,
    agentExecutionVerified: false,
    note:
      "Successful CLI inventory commands do not prove provider authentication, MCP connectivity, model inference, or agent execution. No model prompt was submitted.",
    serviceSideEffects:
      "The standard OpenCode service and configured MCP processes may start or connect while status/inventory commands run. No project files or OpenCode settings are modified by this script.",
    cliAvailable: cliState === "command_succeeded",
  };
}

export function formatRuntimeReport(report) {
  const lines = [
    "OpenCode runtime preflight",
    "==========================",
    "Asset manifest: " + report.assets.state,
  ];

  if (report.assets.agents) {
    lines.push(
      "Agents: " + report.assets.agents.present + "/" + report.assets.agents.expected +
      " present; " + report.assets.agents.missing + " missing; " + report.assets.agents.unsafe + " unsafe."
    );
    lines.push(
      "Skills: " + report.assets.skills.present + "/" + report.assets.skills.expected +
      " present; " + report.assets.skills.missing + " missing; " + report.assets.skills.unsafe + " unsafe."
    );
    lines.push("Manifest runtime status: " + report.assets.runtimeStatus);
  }

  if (report.mode === "assets_only") {
    lines.push("CLI checks: not run (--assets-only).");
  } else {
    for (const check of report.checks) {
      const version = check.version ? " (" + check.version + ")" : "";
      lines.push(check.id + ": " + check.state + version);
    }
  }

  lines.push("Model prompt submitted: no");
  lines.push("Agent execution verified: no");
  lines.push(report.note);
  lines.push(report.serviceSideEffects);
  return lines.join("\n");
}

function parseArguments(argv) {
  const accepted = new Set(["--json", "--assets-only"]);
  const unknown = argv.filter((argument) => !accepted.has(argument));
  if (unknown.length > 0) throw new Error("Unknown argument: " + unknown.join(", "));
  return { json: argv.includes("--json"), assetsOnly: argv.includes("--assets-only") };
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    process.stderr.write(String(error.message) + "\n");
    process.stderr.write("Usage: node scripts/opencode/runtime-preflight.mjs [--json] [--assets-only]\n");
    process.exitCode = 2;
    return;
  }

  const report = buildRuntimeReport({ repositoryRoot: process.cwd(), assetsOnly: options.assetsOnly });
  process.stdout.write(
    (options.json ? JSON.stringify(report, null, 2) : formatRuntimeReport(report)) + "\n"
  );

  const failedChecks = report.checks.some((check) => check.state !== "command_succeeded");
  if (!report.assets.complete || (!options.assetsOnly && failedChecks)) process.exitCode = 1;
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) main();
