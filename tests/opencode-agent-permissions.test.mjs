import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const agentsDirectory = new URL("../.opencode/agents/", import.meta.url);

function hasDenyRule(lines, action) {
  for (let index = 0; index < lines.length - 2; index += 1) {
    if (
      lines[index].trim() === `- action: ${action}` &&
      lines[index + 1].trim() === 'resource: "*"' &&
      lines[index + 2].trim() === "effect: deny"
    ) return true;
  }
  return false;
}

test("read-only OpenCode subagents cannot launch child agents", () => {
  const files = readdirSync(agentsDirectory).filter((name) => name.endsWith(".md"));
  const readOnlyProfiles = [];

  for (const name of files) {
    const source = readFileSync(new URL(name, agentsDirectory), "utf8");
    const lines = source.split("\n").map((line) => line.replace(/\r$/, ""));
    if (lines[0]?.trim() !== "---") continue;
    const end = lines.indexOf("---", 1);
    if (end < 0) continue;
    const frontmatter = lines.slice(1, end);
    if (!frontmatter.some((line) => line.trim() === "mode: subagent")) continue;

    const readOnly = ["edit", "shell", "external_directory"].every((action) =>
      hasDenyRule(frontmatter, action)
    );
    if (!readOnly) continue;

    readOnlyProfiles.push(name);
    assert.ok(
      hasDenyRule(frontmatter, "subagent"),
      `${name} is read-only but does not deny subagent execution`
    );
  }

  assert.ok(readOnlyProfiles.length >= 2, "Expected to audit the read-only agent profiles");
});


test("OpenCode Agent Hub invokes only the primary, fail-closed HumanALE reader", () => {
  const runner = readFileSync(new URL("../desktop/agent-hub.mjs", import.meta.url), "utf8");
  const reader = readFileSync(new URL("../.opencode/agents/humanale-readonly-analyzer.md", import.meta.url), "utf8");
  assert.ok(runner.includes("'--agent','humanale-readonly-analyzer'"));
  assert.ok(runner.includes("value?.allowExternalData!==true"));
  assert.ok(reader.includes("mode: primary"));
  assert.match(reader, /action: "\*"\s+resource: "\*"\s+effect: deny/s);
  for (const action of ["read", "glob", "grep"]) {
    assert.match(reader, new RegExp("action: "+action+"[\\s\\S]{0,60}effect: allow"));
  }
  for (const action of ["edit", "shell", "external_directory", "subagent", "execute"]) {
    assert.doesNotMatch(reader, new RegExp("action: "+action+"[\\s\\S]{0,60}effect: allow"));
  }
});
