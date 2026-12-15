import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

export async function ensureBridgeToken(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    const existing = (await fs.readFile(file, "utf8")).trim();
    if (existing.length >= 48) return existing;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const token = randomBytes(32).toString("base64url");
  await fs.writeFile(file, token + "\n", { encoding: "utf8", mode: 0o600, flag: "w" });
  try { await fs.chmod(file, 0o600); } catch {}
  return token;
}

export function isAuthorized(header, expectedToken) {
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(expectedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
