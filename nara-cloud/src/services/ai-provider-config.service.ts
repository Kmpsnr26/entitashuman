import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

export const MANAGED_PROVIDER_IDS = ["openai", "gemini", "anthropic", "groq", "openrouter"] as const;
export type ManagedProviderId = typeof MANAGED_PROVIDER_IDS[number];
export interface ManagedProviderConfig {
  id: ManagedProviderId;
  model: string;
  enabled: boolean;
  configured: boolean;
  updatedAt: string | null;
}
interface StoredRow { provider_id: ManagedProviderId; model: string; enabled: boolean; encrypted_key: Buffer; iv: Buffer; auth_tag: Buffer; key_version: number; updated_at: Date; }

function encryptionKey(): Buffer {
  const raw = env.AI_PROVIDER_ENCRYPTION_KEY;
  if (!raw) throw new Error("AI_PROVIDER_VAULT_LOCKED");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("AI_PROVIDER_VAULT_KEY_INVALID");
  return key;
}
function providerAad(providerId: ManagedProviderId, model: string): Buffer {
  return Buffer.from(JSON.stringify({ providerId, model }), "utf8");
}
function encrypt(providerId: ManagedProviderId, model: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(providerAad(providerId, model));
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return { encrypted, iv, tag: cipher.getAuthTag(), keyVersion: 1 };
}
function decrypt(row: StoredRow): string {
  if (row.key_version !== 0 && row.key_version !== 1) throw new Error("AI_PROVIDER_VAULT_VERSION_UNSUPPORTED");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), row.iv);
  if (row.key_version === 1) decipher.setAAD(providerAad(row.provider_id, row.model));
  decipher.setAuthTag(row.auth_tag);
  return Buffer.concat([decipher.update(row.encrypted_key), decipher.final()]).toString("utf8");
}
export function isProviderVaultReady(): boolean {
  try { return Boolean(env.AI_PROVIDER_ENCRYPTION_KEY) && Buffer.from(env.AI_PROVIDER_ENCRYPTION_KEY!, "base64").length === 32; }
  catch { return false; }
}
export function providerDefaults(id: ManagedProviderId): { model: string; endpoint: string } {
  const values = {
    openai: { model: env.OPENAI_MODEL, endpoint: "https://api.openai.com/v1/responses" },
    gemini: { model: env.GEMINI_MODEL, endpoint: "https://generativelanguage.googleapis.com" },
    anthropic: { model: env.ANTHROPIC_MODEL, endpoint: "https://api.anthropic.com" },
    groq: { model: "llama-3.3-70b-versatile", endpoint: "https://api.groq.com/openai/v1" },
    openrouter: { model: "", endpoint: "https://openrouter.ai/api/v1" }
  };
  return values[id];
}
export async function listManagedProviders(): Promise<ManagedProviderConfig[]> {
  const result = await pool.query<Pick<StoredRow, "provider_id" | "model" | "enabled" | "updated_at">>(
    "SELECT provider_id, model, enabled, updated_at FROM ai_provider_secrets ORDER BY provider_id"
  );
  return MANAGED_PROVIDER_IDS.map(id => {
    const row = result.rows.find(item => item.provider_id === id);
    return { id, model: row?.model ?? providerDefaults(id).model, enabled: row?.enabled ?? false, configured: Boolean(row), updatedAt: row?.updated_at?.toISOString() ?? null };
  });
}
export async function readManagedProviderSecrets(): Promise<Array<{ id: ManagedProviderId; model: string; key: string; enabled: boolean }>> {
  const result = await pool.query<StoredRow>("SELECT provider_id, model, enabled, encrypted_key, iv, auth_tag, key_version, updated_at FROM ai_provider_secrets WHERE enabled = TRUE");
  return result.rows.map(row => ({ id: row.provider_id, model: row.model, key: decrypt(row), enabled: row.enabled }));
}
export async function saveManagedProvider(id: ManagedProviderId, model: string, key: string, enabled: boolean): Promise<void> {
  const secret = key.trim();
  if (secret.length < 16 || secret.length > 4096) throw new Error("AI_PROVIDER_KEY_INVALID");
  if (!/^[A-Za-z0-9._:/-]{1,120}$/.test(model)) throw new Error("AI_PROVIDER_MODEL_INVALID");
  const sealed = encrypt(id, model, secret);
  await pool.query(
    `INSERT INTO ai_provider_secrets(provider_id, model, enabled, encrypted_key, iv, auth_tag, key_version, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
     ON CONFLICT(provider_id) DO UPDATE SET model=EXCLUDED.model, enabled=EXCLUDED.enabled,
     encrypted_key=EXCLUDED.encrypted_key, iv=EXCLUDED.iv, auth_tag=EXCLUDED.auth_tag, key_version=EXCLUDED.key_version, updated_at=NOW()`,
    [id, model, enabled, sealed.encrypted, sealed.iv, sealed.tag, sealed.keyVersion]
  );
}
export async function setManagedProviderEnabled(id: ManagedProviderId, enabled: boolean): Promise<void> {
  await pool.query("UPDATE ai_provider_secrets SET enabled=$2, updated_at=NOW() WHERE provider_id=$1", [id, enabled]);
}
export async function deleteManagedProvider(id: ManagedProviderId): Promise<void> {
  await pool.query("DELETE FROM ai_provider_secrets WHERE provider_id=$1", [id]);
}
