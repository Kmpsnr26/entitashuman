import assert from "node:assert/strict";
import test from "node:test";

import naraHealth from "../functions/narahealth.js";

test("Neon Functions health handler returns only non-sensitive service status", async () => {
  const response = await naraHealth(
    new Request("https://example.test/", { method: "GET" })
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");

  const body = await response.json();
  assert.deepEqual(body, {
    service: "nara-cloud-functions",
    status: "ok"
  });
  assert.equal(JSON.stringify(body).includes("DATABASE_URL"), false);
  assert.equal(JSON.stringify(body).includes("TOKEN"), false);
});

test("Neon Functions health handler supports HEAD without a response body", async () => {
  const response = await naraHealth(
    new Request("https://example.test/", { method: "HEAD" })
  );

  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
});

test("Neon Functions health handler rejects unsupported methods", async () => {
  const response = await naraHealth(
    new Request("https://example.test/", { method: "POST" })
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
  assert.deepEqual(await response.json(), {
    error: "METHOD_NOT_ALLOWED"
  });
});
