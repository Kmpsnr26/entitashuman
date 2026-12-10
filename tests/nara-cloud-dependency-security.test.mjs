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

test("NARA Cloud Node type definitions match the supported Node.js runtime", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../nara-cloud/package.json", import.meta.url), "utf8")
  );
  const lock = JSON.parse(
    await readFile(new URL("../nara-cloud/package-lock.json", import.meta.url), "utf8")
  );

  const engineMajor = Number(/^>=(\\d+)\\s*</.exec(packageJson.engines?.node ?? "")?.[1]);
  const typesVersion = packageJson.devDependencies?.["@types/node"];
  const lockedTypes = lock.packages?.["node_modules/@types/node"];
  const lockedUndici = lock.packages?.["node_modules/undici-types"];

  assert.ok(engineMajor > 0, "NARA Cloud Node engine must declare a lower-bound major");
  assert.equal(Number(typesVersion?.split(".")[0]), engineMajor);
  assert.equal(lock.packages?.[""]?.devDependencies?.["@types/node"], typesVersion);
  assert.equal(lockedTypes?.version, typesVersion);
  assert.equal(
    lockedTypes?.resolved,
    `https://registry.npmjs.org/@types/node/-/node-${typesVersion}.tgz`
  );
  assert.match(lockedTypes?.integrity ?? "", /^sha512-/);
  assert.equal(lockedTypes?.dependencies?.["undici-types"], "~6.21.0");
  assert.equal(lockedUndici?.version, "6.21.0");
  assert.equal(
    lockedUndici?.resolved,
    "https://registry.npmjs.org/undici-types/-/undici-types-6.21.0.tgz"
  );
  assert.equal(
    lockedUndici?.integrity,
    "sha512-iwDZqg0QAGrg9Rav5H4n0M64c3mkR59cJ6wQp+7C4nI0gsmExaedaYLNO44eT4AtBBwjbTiGPMlt2Md0T9H9JQ=="
  );
});
