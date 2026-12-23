import crypto from "node:crypto";
import { cookies, headers } from "next/headers";

export const ADMIN_COOKIE = "velora_admin";

/** Signing key for the session cookie. No fallback: absent means no session. */
function secret(): string | null {
  const value = process.env.ADMIN_SESSION_SECRET ?? "";
  return value.length ? value : null;
}

function sign(payload: string) {
  const key = secret();
  if (!key) throw new Error("ADMIN_SESSION_SECRET is not configured");
  return crypto.createHmac("sha256", key).update(payload).digest("base64url");
}

export function createToken(hours = 12) {
  const expires = Date.now() + hours * 60 * 60 * 1000;
  const payload = String(expires);
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined): boolean {
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return false;
  }
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  if (!crypto.timingSafeEqual(a, b)) return false;
  return Number(payload) > Date.now();
}

/** Constant-time check: compare digests, never the raw strings. */
export function checkPassword(input: string) {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!input || !expected) return false;
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function isAdmin() {
  // Server hosts set an httpOnly cookie; static hosts send a bearer token
  // because the admin page lives on a different origin from the API.
  const headerList = await headers();
  const auth = headerList.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    if (verifyToken(auth.slice(7).trim())) return true;
  }
  const store = await cookies();
  return verifyToken(store.get(ADMIN_COOKIE)?.value);
}
