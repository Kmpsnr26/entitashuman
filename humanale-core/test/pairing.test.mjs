import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ensureBridgeToken, isAuthorized } from "../src/pairing.mjs";

test("bridge token is persisted and reused", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "humanale-pair-"));
  try {
    const file = path.join(root, "secrets", "bridge.token");
    const first = await ensureBridgeToken(file);
    const second = await ensureBridgeToken(file);
    assert.equal(first, second);
    assert.ok(first.length >= 48);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test("bridge authorization checks bearer token exactly", () => {
  assert.equal(isAuthorized("Bearer secret-token", "secret-token"), true);
  assert.equal(isAuthorized("Bearer wrong", "secret-token"), false);
  assert.equal(isAuthorized("secret-token", "secret-token"), false);
});
