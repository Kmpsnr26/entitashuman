import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MemoryStore } from "../src/memory-store.mjs";
import { ProjectManager } from "../src/project-manager.mjs";
import { HumanALECore } from "../src/runtime.mjs";

test("memory appends, reads and searches entries", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-memory-"));
  try {
    const memory = new MemoryStore(path.join(root, "memory.jsonl"));
    await memory.append({ user: "Halo HumanALE", assistant: "Halo!" });
    assert.equal((await memory.recent()).length, 1);
    assert.equal((await memory.search("humanale")).length, 1);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("project creation requires confirmation and stays in workspace", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-projects-"));
  try {
    const manager = new ProjectManager(path.join(root, "workspace"));
    const preview = await manager.create("contoh-proyek", "uji");
    assert.equal(preview.requiresConfirmation, true);
    assert.equal((await manager.list()).length, 0);
    const created = await manager.create("contoh-proyek", "uji", { confirm: true });
    assert.equal(created.created, true);
    assert.match(await fs.readFile(path.join(created.path, "README.md"), "utf8"), /uji/);
    await assert.rejects(manager.create("../escape", "uji", { confirm: true }));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("core starts in local fallback and registers built-in agents", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-core-"));
  try {
    const core = new HumanALECore({
      memoryFile: path.join(root, "memory", "chat.jsonl"),
      workspace: path.join(root, "projects"),
      provider: { endpoint: "", model: "", apiKey: "" }
    });
    await core.initialize();
    assert.equal(core.status().mode, "local-fallback");
    assert.deepEqual(core.agents.list().map(agent => agent.id).sort(), ["coding-agent", "memory", "project-manager", "task-agent"]);
    const reply = await core.chat("Halo");
    assert.match(reply.answer, /HumanALE Core aktif/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("project files are confined to a project and writes require confirmation", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-files-"));
  try {
    const manager = new ProjectManager(path.join(root, "workspace"));
    await manager.create("demo", "demo", { confirm: true });
    const preview = await manager.writeFile("demo", "src/index.js", "export default 1;");
    assert.equal(preview.requiresConfirmation, true);
    const written = await manager.writeFile("demo", "src/index.js", "export default 1;", { confirm: true });
    assert.equal(written.written, true);
    assert.equal((await manager.readFile("demo", "src/index.js")).content, "export default 1;");
    await assert.rejects(manager.readFile("demo", "../outside.txt"));
    await assert.rejects(manager.writeFile("demo", "../outside.txt", "bad", { confirm: true }));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
