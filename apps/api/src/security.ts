import {
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCb);
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, digest] = encoded.split(":");
  if (algorithm !== "scrypt" || !salt || !digest) return false;
  const expected = Buffer.from(digest, "hex");
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export const tokenHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const permissions: Record<string, readonly string[]> = {
  SUPER_ADMIN: [
    "exam:read",
    "exam:create",
    "audit:read",
    "people:manage",
    "station:manage",
    "exam:control",
  ],
  EXAM_ADMIN: [
    "exam:read",
    "exam:create",
    "people:manage",
    "station:manage",
    "exam:control",
  ],
  EXAMINER: [],
  CANDIDATE: [],
};
