import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("NARA Cloud locks cross-spawn to a patched release", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../nara-cloud/package.json", import.meta.url), "utf8")
  );
  const lock = JSON.parse(
    await readFile(new URL("../nara-cloud/package-lock.json", import.meta.url), "utf8")
  );

  const requiredVersion = "7.1.2";
  assert.equal(packageJson.overrides?.["cross-spawn"], requiredVersion);
  assert.equal(lock.packages?.["node_modules/cross-spawn"]?.version, requiredVersion);
  assert.equal(
    lock.packages?.["node_modules/cross-spawn"]?.resolved,
    `https://registry.npmjs.org/cross-spawn/-/cross-spawn-${requiredVersion}.tgz`
  );
  assert.match(
    lock.packages?.["node_modules/cross-spawn"]?.integrity ?? "",
    /^sha512-/
  );
});
