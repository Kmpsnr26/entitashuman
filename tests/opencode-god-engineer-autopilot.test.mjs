import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const frontmatter = (source) => {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  assert.ok(match, "agent/command must contain YAML frontmatter");
  return match[1];
};

const orchestrator = read(".opencode/agents/project/god-engineer.md");
const autopilot = read(".opencode/agents/project/agent-autopilot.md");
const godCommand = read(".opencode/commands/god.md");
const autopilotCommand = read(".opencode/commands/autopilot.md");
const guide = read("docs/opencode-god-engineer-autopilot.md");

test("ALECORE GOD ENGINEER remains a primary orchestrator with bounded specialist delegation", () => {
  const meta = frontmatter(orchestrator);
  assert.match(meta, /^mode: primary$/m);
  assert.match(meta, /^name: god-engineer$/m);
  assert.match(orchestrator, /ALECORE — GOD ENGINEER/);
  assert.match(orchestrator, /Critical analysis/);
  assert.match(orchestrator, /single-writer rule/i);
  assert.match(orchestrator, /independent reviewer/i);
  assert.match(orchestrator, /Never rewrite your own permissions/i);
  assert.match(meta, /action: subagent[\s\S]*?resource: "\*"\s+effect: deny/);
  for (const id of ["architecture-planner","debugging-specialist","backend-developer","frontend-developer","database-engineer","code-reviewer","security-auditor","test-engineer","quality-controller"]) {
    assert.match(meta, new RegExp("action: subagent\\s+resource: \"" + id + "\"\\s+effect: allow"));
  }
});

test("Agent AutoPilot is a primary profile that must finish, verify, repair, and independently review", () => {
  const meta = frontmatter(autopilot);
  assert.match(meta, /^mode: primary$/m);
  for (const required of [
    /AGENT AUTOPILOT/,
    /Required execution loop/,
    /Diagnose deeply/,
    /Implement/,
    /Verify and repair/,
    /Independent review/,
    /COMPLETE/,
    /BLOCKED/,
    /up to six meaningful iterations/,
    /Do not repeat an identical failed command/,
    /Never change your own agent configuration/
  ]) assert.match(autopilot, required);
  assert.match(meta, /action: edit\s+resource: "\*"\s+effect: allow/);
  assert.match(meta, /action: read\s+resource: "\*\.env"\s+effect: deny/);
  assert.match(meta, /action: read\s+resource: "\*\*\/\*secret\*"\s+effect: deny/);
  assert.match(meta, /action: read\s+resource: "\*\.env\.example"\s+effect: allow/);
  assert.match(meta, /action: external_directory\s+resource: "\*"\s+effect: deny/);
  assert.match(meta, /action: shell\s+resource: "npm test"\s+effect: allow/);
  assert.match(meta, /action: shell\s+resource: "git push \*"\s+effect: deny/);
  assert.match(meta, /action: shell\s+resource: "git merge \*"\s+effect: deny/);
  const allowedShellCommands = [...meta.matchAll(/action: shell\s+resource: "([^"]+)"\s+effect: allow/g)].map((m) => m[1]);
  assert.ok(allowedShellCommands.length > 0);
  assert.ok(allowedShellCommands.every((command) => !command.includes("*")), "shell allowlist must contain exact commands only");
  assert.match(meta, /action: edit\s+resource: "\*\.env"\s+effect: deny/);
  assert.match(meta, /action: edit\s+resource: "\.opencode/);
});

test("AutoPilot and God Engineer slash commands bind to their intended primary agents", () => {
  const autoMeta = frontmatter(autopilotCommand);
  const godMeta = frontmatter(godCommand);
  assert.match(autoMeta, /^agent: agent-autopilot$/m);
  assert.match(autoMeta, /^subagent: false$/m);
  assert.match(godMeta, /^agent: god-engineer$/m);
  assert.match(godMeta, /^subagent: false$/m);
  assert.match(autopilotCommand, /\$ARGUMENTS/);
  assert.match(godCommand, /\$ARGUMENTS/);
});

test("documentation states evidence-based completion and safe self-improvement boundaries", () => {
  assert.match(guide, /\/autopilot/);
  assert.match(guide, /six times/);
  assert.match(guide, /must never automatically rewrite its own prompt, permissions/);
  assert.match(guide, /does not imply universal abilities/);
  assert.match(guide, /production integrations/);
});

test("agent permissions whitelist only discovered project agents and curated skills", () => {
  const meta = frontmatter(autopilot);
  const subagentAllow = [...meta.matchAll(/action: subagent\s+resource: "([^"]+)"\s+effect: allow/g)].map((m) => m[1]);
  const skillAllow = [...meta.matchAll(/action: skill\s+resource: "([^"]+)"\s+effect: allow/g)].map((m) => m[1]);
  assert.ok(subagentAllow.length >= 20);
  assert.equal(new Set(subagentAllow).size, subagentAllow.length);
  assert.deepEqual(skillAllow.sort(), [
    "ai-llm-engineering","backend-api-engineering","browser-api-automation","database-firebase",
    "devops-docker-ci","documentation-research","frontend-ui-ux","fullstack-engineering",
    "git-github-workflow","mobile-android","security-code-audit","testing-debugging"
  ].sort());
});
