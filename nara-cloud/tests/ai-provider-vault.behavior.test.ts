import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  openProviderSecret,
  sealProviderSecret
} from "../src/security/provider-vault.js";

const providerId = "openai";
const model = "gpt-4.1-mini";
const secret = "provider-secret-fixture-abcdefghijklmnopqrstuvwxyz";

test("provider vault AES-256-GCM round-trips secrets and generates fresh 96-bit IVs", () => {
  const key = randomBytes(32);
  const first = sealProviderSecret(key, providerId, model, secret);
  const second = sealProviderSecret(key, providerId, model, secret);

  assert.equal(first.keyVersion, 1);
  assert.equal(first.iv.length, 12);
  assert.equal(first.tag.length, 16);
  assert.equal(openProviderSecret(key, providerId, model, first), secret);
  assert.equal(openProviderSecret(key, providerId, model, second), secret);
  assert.notDeepEqual(first.iv, second.iv);
});

test("provider vault rejects ciphertext copied to another provider or model", () => {
  const key = randomBytes(32);
  const envelope = sealProviderSecret(key, providerId, model, secret);

  assert.throws(() => openProviderSecret(key, "groq", model, envelope));
  assert.throws(() => openProviderSecret(key, providerId, "different-model", envelope));
});

test("provider vault rejects modified ciphertext, authentication tag and wrong keys", () => {
  const key = randomBytes(32);
  const wrongKey = randomBytes(32);
  const envelope = sealProviderSecret(key, providerId, model, secret);

  const modifiedCiphertext = {
    ...envelope,
    encrypted: Buffer.from(envelope.encrypted)
  };
  modifiedCiphertext.encrypted[0] ^= 0xff;
  assert.throws(() => openProviderSecret(key, providerId, model, modifiedCiphertext));

  const modifiedTag = {
    ...envelope,
    tag: Buffer.from(envelope.tag)
  };
  modifiedTag.tag[0] ^= 0xff;
  assert.throws(() => openProviderSecret(key, providerId, model, modifiedTag));

  assert.throws(() => openProviderSecret(wrongKey, providerId, model, envelope));
});

test("provider vault rejects legacy key versions, malformed metadata and invalid key lengths", () => {
  const key = randomBytes(32);
  const envelope = sealProviderSecret(key, providerId, model, secret);

  assert.throws(
    () => openProviderSecret(key, providerId, model, { ...envelope, keyVersion: 0 }),
    /AI_PROVIDER_VAULT_VERSION_UNSUPPORTED/
  );
  assert.throws(
    () => openProviderSecret(key, providerId, model, { ...envelope, iv: Buffer.alloc(8) }),
    /AI_PROVIDER_VAULT_CIPHERTEXT_INVALID/
  );
  assert.throws(
    () => sealProviderSecret(randomBytes(31), providerId, model, secret),
    /AI_PROVIDER_VAULT_KEY_INVALID/
  );
  assert.throws(
    () => openProviderSecret(randomBytes(33), providerId, model, envelope),
    /AI_PROVIDER_VAULT_KEY_INVALID/
  );
});
