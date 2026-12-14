import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SCRYPT_COST = 16384;

/** Hash a password with scrypt into a self-describing `scrypt:<salt>:<hash>` string. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_COST }).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

/** Verify a plaintext password against a stored `hashPassword` result. */
export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) {
    return false;
  }
  let candidate: Buffer;
  let expected: Buffer;
  try {
    candidate = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_COST });
    expected = Buffer.from(hash, "hex");
  } catch {
    return false;
  }
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
