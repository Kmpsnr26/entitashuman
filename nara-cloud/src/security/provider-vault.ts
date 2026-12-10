import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_VERSION = 1;

export interface ProviderVaultEnvelope {
  encrypted: Buffer;
  iv: Buffer;
  tag: Buffer;
  keyVersion: number;
}

function assertKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new Error("AI_PROVIDER_VAULT_KEY_INVALID");
  }
}

function providerAad(providerId: string, model: string): Buffer {
  return Buffer.from(JSON.stringify({ providerId, model }), "utf8");
}

/** Encrypt one provider credential and authenticate its routing identity. */
export function sealProviderSecret(
  key: Buffer,
  providerId: string,
  model: string,
  secret: string
): ProviderVaultEnvelope {
  assertKey(key);
  if (!providerId || !model || typeof secret !== "string") {
    throw new Error("AI_PROVIDER_VAULT_INPUT_INVALID");
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(providerAad(providerId, model));
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final()
  ]);

  return {
    encrypted,
    iv,
    tag: cipher.getAuthTag(),
    keyVersion: KEY_VERSION
  };
}

/** Decrypt only ciphertext authenticated for the same provider, model and key version. */
export function openProviderSecret(
  key: Buffer,
  providerId: string,
  model: string,
  envelope: ProviderVaultEnvelope
): string {
  assertKey(key);
  if (envelope.keyVersion !== KEY_VERSION) {
    throw new Error("AI_PROVIDER_VAULT_VERSION_UNSUPPORTED");
  }
  if (
    !Buffer.isBuffer(envelope.encrypted) ||
    !Buffer.isBuffer(envelope.iv) ||
    envelope.iv.length !== IV_BYTES ||
    !Buffer.isBuffer(envelope.tag) ||
    envelope.tag.length !== AUTH_TAG_BYTES ||
    !providerId ||
    !model
  ) {
    throw new Error("AI_PROVIDER_VAULT_CIPHERTEXT_INVALID");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, envelope.iv);
  decipher.setAAD(providerAad(providerId, model));
  decipher.setAuthTag(envelope.tag);
  return Buffer.concat([
    decipher.update(envelope.encrypted),
    decipher.final()
  ]).toString("utf8");
}
