import crypto from "node:crypto";
import { cookies, headers } from "next/headers";

export const ADMIN_COOKIE = "velora_admin";

function secret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || "velora-dev-secret";
}

function sign(payload: string) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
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
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  if (!crypto.timingSafeEqual(a, b)) return false;
  return Number(payload) > Date.now();
}

export function checkPassword(input: string) {
  const expected = process.env.ADMIN_PASSWORD || "velora-admin";
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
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
