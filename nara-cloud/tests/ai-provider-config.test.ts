import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("AI provider vault encrypts secrets with authenticated AES-256-GCM and random IV", async () => {
  const [source, vault] = await Promise.all([
    readFile(new URL("src/services/ai-provider-config.service.ts", root), "utf8"),
    readFile(new URL("src/security/provider-vault.ts", root), "utf8")
  ]);
  assert.match(vault, /createCipheriv\("aes-256-gcm"/);
  assert.match(vault, /createDecipheriv\("aes-256-gcm"/);
  assert.match(vault, /randomBytes\(IV_BYTES\)/);
  assert.match(vault, /cipher\.getAuthTag\(\)/);
  assert.match(vault, /decipher\.setAuthTag\(envelope\.tag\)/);
  assert.match(vault, /cipher\.setAAD\(providerAad\(providerId, model\)\)/);
  assert.match(vault, /decipher\.setAAD\(providerAad\(providerId, model\)\)/);
  assert.match(vault, /envelope\.keyVersion !== KEY_VERSION/);
  assert.match(source, /AI_PROVIDER_ENCRYPTION_KEY/);
  assert.match(source, /key\.toString\("base64"\) !== raw/);
  assert.match(source, /sealProviderSecret/);
  assert.match(source, /openProviderSecret/);
  assert.doesNotMatch(source + vault, /console\.(log|info|debug).*secret/i);
});

test("provider configuration API is Owner-authenticated, CSRF-protected and never returns secrets", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /router\.use\(\s*requireApiAuth\s*\)/);
  assert.match(routes, /router\.put\("\/providers\/config"[\s\S]*?requireTrustedOrigin[\s\S]*?requireJsonContentType[\s\S]*?requireCsrf/);
  assert.match(routes, /router\.post\("\/providers\/:[^"]+\/test"[\s\S]*?requireTrustedOrigin[\s\S]*?requireJsonContentType[\s\S]*?requireCsrf/);
  assert.match(routes, /router\.delete\("\/providers\/:id"[\s\S]*?requireTrustedOrigin[\s\S]*?requireCsrf/);
  assert.doesNotMatch(routes, /res\.json\([^\n]*(?:apiKey|encrypted_key|auth_tag)/i);
});

test("provider vault schema constrains IDs and stores authenticated ciphertext metadata", async () => {
  const migration = await readFile(new URL("src/db/migrate.ts", root), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS ai_provider_secrets/);
  assert.match(migration, /provider_id TEXT PRIMARY KEY CHECK/);
  assert.match(migration, /encrypted_key BYTEA NOT NULL/);
  assert.match(migration, /octet_length\(iv\) = 12/);
  assert.match(migration, /octet_length\(auth_tag\) = 16/);
});

test("provider setup defaults use the same documented model IDs in UI and server status", async () => {
  const [ui, service] = await Promise.all([
    readFile(new URL("src/web/mobile-console.ts", root), "utf8"),
    readFile(new URL("src/services/ai-provider-config.service.ts", root), "utf8")
  ]);
  assert.ok(ui.includes('openai: "", gemini: "", anthropic: ""'));
  assert.ok(ui.includes('groq: "openai/gpt-oss-120b", openrouter: ""'));
  assert.ok(service.includes('groq: { model: "openai/gpt-oss-120b", endpoint: "https://api.groq.com/openai/v1" }'));
  assert.equal(service.includes("llama-3.3-70b-versatile"), false);
});;

test("provider setup panel never persists credentials in browser storage", async () => {
  const ui = await readFile(new URL("src/web/mobile-console.ts", root), "utf8");
  assert.match(ui, /provider-config/);
  assert.match(ui, /managed-key/);
  assert.match(ui, /X-CSRF-Token/);
  assert.match(ui, /managed-key.*\.value = ""/);
  assert.doesNotMatch(ui, /localStorage|sessionStorage|OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY/);
});


test("provider vault rejects and removes legacy ciphertext without authenticated row binding", async () => {
  const [source, vault, migration] = await Promise.all([
    readFile(new URL("src/services/ai-provider-config.service.ts", root), "utf8"),
    readFile(new URL("src/security/provider-vault.ts", root), "utf8"),
    readFile(new URL("src/db/migrate.ts", root), "utf8")
  ]);
  assert.match(vault, /cipher\.setAAD\(providerAad\(providerId, model\)\)/);
  assert.match(vault, /decipher\.setAAD\(providerAad\(providerId, model\)\)/);
  assert.match(vault, /envelope\.keyVersion !== KEY_VERSION/);
  assert.match(source, /key_version = 1/);
  assert.match(source, /enabled = TRUE AND key_version = 1/);
  assert.match(migration, /DELETE FROM ai_provider_secrets WHERE key_version = 0/);
  assert.match(migration, /CHECK \(key_version = 1\)/);
});

test("provider disable and delete invalidate the live gateway before audit or refresh", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /await setManagedProviderEnabled\([\s\S]*?\);\s*invalidateManagedGateway\(id as ManagedProviderId\);\s*await audit\([\s\S]*?\);\s*await refreshGatewayAfterMutation\(\);/);
  assert.match(routes, /await deleteManagedProvider\([\s\S]*?\);\s*invalidateManagedGateway\(id as ManagedProviderId\);\s*await audit\([\s\S]*?\);\s*await refreshGatewayAfterMutation\(\);/);
  });

test("managed-provider recovery keeps single-flight capped backoff retryable after repeated failures", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /managedRefreshInFlight: Promise<void> \| null/);
  assert.match(routes, /managedRefreshFailures = Math\.min\(managedRefreshFailures \+ 1, 5\)/);
  assert.match(routes, /Math\.min\(1000 \* \(2 \*\* \(managedRefreshFailures - 1\)\), 30000\)/);
  assert.doesNotMatch(routes, /managedRefreshFailures >= 5 \|\|/);
  assert.match(routes, /await recoverManagedGateway\(\)/);
});


test("provider mutation invalidates cached credentials before audit and gateway refresh", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /await saveManagedProvider\([\s\S]*?\);\s*invalidateManagedGateway\(id as ManagedProviderId\);\s*await audit\([\s\S]*?\);\s*await refreshGatewayAfterMutation\(\);/);
  assert.match(routes, /await setManagedProviderEnabled\([\s\S]*?\);\s*invalidateManagedGateway\(id as ManagedProviderId\);\s*await audit\([\s\S]*?\);\s*await refreshGatewayAfterMutation\(\);/);
  assert.match(routes, /await deleteManagedProvider\([\s\S]*?\);\s*invalidateManagedGateway\(id as ManagedProviderId\);\s*await audit\([\s\S]*?\);\s*await refreshGatewayAfterMutation\(\);/);
});

test("managed provider startup recovery uses single-flight bounded backoff", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /managedRefreshInFlight: Promise<void> \| null/);
  assert.match(routes, /managedRefreshFailures = Math\.min\(managedRefreshFailures \+ 1, 5\)/);
  assert.match(routes, /Math\.min\(1000 \* \(2 \*\* \(managedRefreshFailures - 1\)\), 30000\)/);
  assert.match(routes, /await recoverManagedGateway\(\)/);
});

test("provider invalidation preserves unrelated providers and stale refreshes cannot restore revoked keys", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /gatewayRevision \+= 1;\s*activeGatewayProviders = activeGatewayProviders\.filter\(provider => provider\.id !== providerId\);\s*gateway = createGateway\(activeGatewayProviders\)/);
  assert.match(routes, /const refreshRevision = gatewayRevision/);
  assert.match(routes, /if \(refreshRevision !== gatewayRevision\) return/);
  assert.match(routes, /activeGatewayProviders = \[\.\.\.defaults, \.\.\.managed\]/);
});


test("successful managed-provider refreshes are throttled and mutations bypass the cooldown", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  assert.match(routes, /const MANAGED_REFRESH_SUCCESS_TTL_MS = 30_000/);
  assert.match(routes, /managedRefreshRetryAt = Date\.now\(\) \+ MANAGED_REFRESH_SUCCESS_TTL_MS/);
  assert.match(routes, /async function refreshGatewayAfterMutation\(\): Promise<void>/);
  assert.match(routes, /if \(Date\.now\(\) < managedRefreshRetryAt\) return/);
});

test("provider test rejects empty upstream responses and the UI verifies real responses", async () => {
  const routes = await readFile(new URL("src/routes/ai.routes.ts", root), "utf8");
  const ui = await readFile(new URL("src/web/mobile-console.ts", root), "utf8");
  assert.match(routes, /if \(!result\.text\.trim\(\)\) return res\.status\(502\)\.json\(\{ error: "AI_PROVIDER_EMPTY_RESPONSE" \}\)/);
  assert.match(routes, /responseReceived: true/);
  assert.match(ui, /result\.responseReceived !== true/);
});

test("changing the managed provider refreshes its test eligibility", async () => {
  const ui = await readFile(new URL("src/web/mobile-console.ts", root), "utf8");
  assert.match(ui, /managed-provider".*addEventListener\("change",[\s\S]*?void loadProviderSettings\(\)/);
});
