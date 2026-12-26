import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) throw new Error("Password must contain 12–256 characters");
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64, params);
  return "scrypt-v1:" + salt + ":" + key.toString("hex");
}
export async function verifyPassword(password, stored) {
  if (typeof password !== "string" || password.length > 256 || typeof stored !== "string") return false;
  const match = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(stored);
  if (!match) return false;
  const key = await derive(password, match[1], 64, params);
  return timingSafeEqual(key, Buffer.from(match[2], "hex"));
}
export const newSessionToken = () => randomBytes(32).toString("hex");
export const digestSessionToken = token => createHash("sha256").update(token).digest("hex");
