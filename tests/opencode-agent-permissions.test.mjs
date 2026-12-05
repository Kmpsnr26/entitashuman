import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const agentsDirectory = new URL("../.opencode/agents/", import.meta.url);

function deniesAll(frontmatter, action) {
  const escaped = action.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `-\\s*action:\\s*${escaped}\\s*\\n\\s*resource:\\s*["']?\\*["']?\\s*\\n\\s*effect:\\s*deny`
  ).test(frontmatter);
}

test("read-only OpenCode subagents cannot launch child agents", () => {
  const files = readdirSync(agentsDirectory).filter((name) => name.endsWith(".md"));
  const readOnlyProfiles = [];

  for (const name of files) {
    const source = readFileSync(new URL(name, agentsDirectory), "utf8");
    const match = source.match(/^---\\s*\\r?\\n([\\s\\S]*?)\\r?\\n---/);
    if (!match || !/^mode:\\s*subagent\\s*$/m.test(match[1])) continue;

    const frontmatter = match[1];
    const readOnly = ["edit", "shell", "external_directory"].every((action) =>
      deniesAll(frontmatter, action)
    );
    if (!readOnly) continue;

    readOnlyProfiles.push(name);
    assert.ok(
      deniesAll(frontmatter, "subagent"),
      `${name} is read-only but does not deny subagent execution`
    );
  }

  assert.ok(readOnlyProfiles.length >= 2, "Expected to audit the read-only agent profiles");
});
