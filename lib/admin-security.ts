/**
 * Two-factor (TOTP) helpers for the admin sign-in.
 *
 * Runs on the Cloudflare Pages Function: Web Crypto only, no dependencies.
 * The secret never leaves the server except as the setup key shown once during
 * enrolment.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** RFC 4648 base32, no padding. Throws on characters outside the alphabet. */
export function base32Decode(secret: string): Uint8Array {
  const clean = secret.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error("invalid base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** A fresh 160-bit secret as base32, the length authenticator apps expect. */
export function newTotpSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

/** 4-4-4-... grouping, so the key can be read off a phone screen. */
export function formatSetupKey(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(" ");
}

async function totpAt(secret: string, counter: number): Promise<string> {
  const keyBytes = base32Decode(secret);
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const message = new Uint8Array(8);
  let value = counter;
  for (let i = 7; i >= 0; i--) {
    message[i] = value & 0xff;
    value = Math.floor(value / 256);
  }
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * Accept the current 30-second code and one step either side, to allow for a
 * phone whose clock is a little off. Codes must be exactly six digits.
 *
 * Returns the 30-second step that matched, or -1. The caller records the step
 * it accepted, so the same six digits cannot be used a second time: without
 * that, an intercepted code stays usable for the whole window it covers.
 */
export async function verifyTotpStep(secret: string, code: string, now = Date.now()): Promise<number> {
  const digits = String(code ?? "").replace(/\D/g, "");
  if (digits.length !== 6) return -1;
  const counter = Math.floor(now / 1000 / 30);
  for (let drift = -1; drift <= 1; drift++) {
    const expected = await totpAt(secret, counter + drift);
    let diff = 0;
    for (let i = 0; i < 6; i++) diff |= expected.charCodeAt(i) ^ digits.charCodeAt(i);
    if (diff === 0) return counter + drift;
  }
  return -1;
}

/** Boolean form, for the paths that only need "is this code valid". */
export async function verifyTotp(secret: string, code: string, now = Date.now()): Promise<boolean> {
  return (await verifyTotpStep(secret, code, now)) >= 0;
}

/** The otpauth:// link an authenticator app opens straight from a tap. */
export function otpauthUrl(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
