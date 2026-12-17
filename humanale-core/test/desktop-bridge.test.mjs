import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { createHumanALECoreBridge } from "../../desktop/humanale-core-bridge.mjs";

test("desktop bridge exposes local Core without leaking provider credentials", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-bridge-"));
  try {
    const bridge = await createHumanALECoreBridge({
      userDataPath: dir,
      env: { HUMANALE_LLM_ENDPOINT: "", HUMANALE_LLM_MODEL: "", HUMANALE_LLM_API_KEY: "must-not-appear" }
    });
    const status = bridge.status();
    assert.equal(status.name, "HumanALE Core");
    assert.equal(status.mode, "local-fallback");
    assert.equal(JSON.stringify(status).includes("must-not-appear"), false);
    const reply = await bridge.chat("Halo HumanALE", "test-session");
    assert.equal(reply.sessionId, "test-session");
    assert.equal(typeof reply.answer, "string");
    assert.ok(reply.answer.length > 0);
    assert.deepEqual(bridge.agents().map(agent => agent.id), ["project-manager", "memory", "task-agent", "coding-agent"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("desktop bridge lists Core agents and requires explicit project confirmation", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-bridge-"));
  try {
    const bridge = await createHumanALECoreBridge({ userDataPath: dir, env: {} });
    assert.deepEqual(bridge.agents().map(agent => agent.id), ["project-manager", "memory", "task-agent", "coding-agent"]);
    assert.deepEqual(await bridge.projects(), []);
    const preview = await bridge.createProject("uji-proyek", "Proyek uji", false);
    assert.equal(preview.requiresConfirmation, true);
    assert.deepEqual(await bridge.projects(), []);
    const created = await bridge.createProject("uji-proyek", "Proyek uji", true);
    assert.equal(created.created, true);
    assert.equal(created.name, "uji-proyek");
    assert.equal((await bridge.projects()).length, 1);
    await assert.rejects(() => bridge.createProject("../tidak-aman", "", true), /Nama proyek tidak valid/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("desktop bridge validates message size and empty input", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-bridge-"));
  try {
    const bridge = await createHumanALECoreBridge({ userDataPath: dir, env: {} });
    await assert.rejects(() => bridge.chat("   "), /Pesan wajib diisi/);
    await assert.rejects(() => bridge.chat("x".repeat(12001)), /12.000 karakter/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
