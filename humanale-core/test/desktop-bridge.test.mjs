import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { createHumanALECoreBridge } from "../../desktop/humanale-core-bridge.mjs";

async function fixture(options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-bridge-"));
  const bridge = await createHumanALECoreBridge({ userDataPath: dir, env: {}, ...options });
  return { dir, bridge, cleanup: () => fs.rm(dir, { recursive: true, force: true }) };
}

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

test("Core project confirmation is one-time, short-lived and bound to its Creator session", async () => {
  const { dir, bridge, cleanup } = await fixture();
  try {
    assert.deepEqual(bridge.agents().map(agent => agent.id), ["project-manager", "memory", "task-agent", "coding-agent"]);
    assert.deepEqual(await bridge.projects(), []);

    const preview = await bridge.prepareProject("uji-proyek", "Proyek uji", "creator-1");
    assert.equal(preview.requiresConfirmation, true);
    assert.equal(typeof preview.confirmationToken, "string");
    assert.ok(preview.confirmationToken.length > 20);
    assert.deepEqual(await bridge.projects(), []);

    await assert.rejects(
      () => bridge.confirmProject(preview.confirmationToken, "creator-2"),
      /terikat ke sesi Creator/
    );
    assert.deepEqual(await bridge.projects(), []);

    const created = await bridge.confirmProject(preview.confirmationToken, "creator-1");
    assert.equal(created.created, true);
    assert.equal(created.name, "uji-proyek");
    assert.equal((await bridge.projects()).length, 1);

    await assert.rejects(
      () => bridge.confirmProject(preview.confirmationToken, "creator-1"),
      /tidak valid atau sudah digunakan/
    );
    await assert.rejects(
      () => bridge.prepareProject("../tidak-aman", "", "creator-1"),
      /Nama proyek tidak valid/
    );
  } finally {
    await cleanup();
  }
});

test("expired Core project confirmations cannot write to the workspace", async () => {
  let clock = 1000;
  const { bridge, cleanup } = await fixture({
    now: () => clock,
    confirmationTtlMs: 5000
  });
  try {
    const preview = await bridge.prepareProject("proyek-kedaluwarsa", "Tidak boleh dibuat", "creator");
    clock += 5001;
    await assert.rejects(
      () => bridge.confirmProject(preview.confirmationToken, "creator"),
      /kedaluwarsa/
    );
    assert.deepEqual(await bridge.projects(), []);
  } finally {
    await cleanup();
  }
});

test("desktop bridge validates message size and empty input", async () => {
  const { bridge, cleanup } = await fixture();
  try {
    await assert.rejects(() => bridge.chat("   "), /Pesan wajib diisi/);
    await assert.rejects(() => bridge.chat("x".repeat(12001)), /12.000 karakter/);
  } finally {
    await cleanup();
  }
});
