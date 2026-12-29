import { normalizeEgPhone } from "../../lib/phone";
import { formatSetupKey, newTotpSecret, otpauthUrl, verifyTotp, verifyTotpStep } from "../../lib/admin-security";

// Velora Bakery API — Cloudflare Pages Function.
//
// Served at /api/* on the same origin as the static site, so the browser needs
// no CORS and no separate API host:
//
//   GET    /api/menu                 menu rows (price + availability overrides)
//   POST   /api/orders               create an order (totals recomputed here)
//   GET    /api/orders/<number>      one order, public fields only
//   GET    /api/orders               admin: all orders
//   PATCH  /api/orders/<number>      admin: change status
//   PATCH  /api/menu                 admin: change price / availability / names
//   POST   /api/menu                 admin: add an item with a photo (form upload)
//   DELETE /api/menu?id=             admin: remove an added item and its photo
//   POST   /api/admin/login          { password } -> HttpOnly session cookie
//   POST   /api/admin/logout         clears the session cookie
//
// Secrets (Pages project -> Settings -> Environment variables):
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_PASSWORD,
// ADMIN_SESSION_SECRET, RESEND_API_KEY, ORDER_EMAIL_TO, ORDER_EMAIL_FROM.
// The database is Supabase (PostgREST) with the service role key.

type Env = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_PASSWORD_HASH?: string;
  ADMIN_SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
  ORDER_EMAIL_TO?: string;
  ORDER_EMAIL_FROM?: string;
  TURNSTILE_SECRET?: string;
};

// Filled at the start of each request from context.env. Every request in an
// isolate carries the same project env, so a single holder is safe here.
let CFG: Env = {};

const ZONES: Record<string, number> = {
  smouha: 20,
  "sidi-gaber": 30,
  "san-stefano": 50,
  montaza: 60,
};

const MINIMUM_ORDER = 100;
const STATUSES = [
  "new",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
];


// The admin session travels in an HttpOnly cookie, so the API must be same-origin
// and no wildcard CORS is granted. Responses carry customer data: never cache them.
const CORS: Record<string, string> = {
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", ...extra },
  });
}

/* ------------------------------ database ------------------------------ */

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${CFG.SUPABASE_URL ?? ""}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: CFG.SUPABASE_SERVICE_ROLE_KEY ?? "",
      Authorization: `Bearer ${CFG.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

type MenuRow = {
  id: string;
  name_en: string | null;
  name_ar: string | null;
  price: number | null;
  available: boolean | null;
  stock_qty: number | null;
  // Set only on items added from the admin form. Those live in a JSON file in
  // Supabase Storage (with their photo), not in the menu_items table, so a new
  // item needs no database change at all.
  category?: string | null;
  description_en?: string | null;
  description_ar?: string | null;
  image_url?: string | null;
  badge?: string | null;
  sort?: number | null;
  custom?: boolean;
};

const CATEGORIES = ["viennoiserie", "signature", "cakes", "tarts", "cookies", "boxes"];

/* ----------------------------- item storage ---------------------------- */
// One public Storage bucket holds the photos; the item list and the categories
// added from the admin form live as JSON files in a private bucket. No database.

const MENU_BUCKET = "menu";
const DATA_BUCKET = "menu-data";
const MENU_FILE = "items.json";
const CATEGORY_FILE = "categories.json";
const IMAGE_FILE = "images.json";
const TWO_FA_FILE = "admin-2fa.json";
const ACTIVITY_FILE = "activity.json";
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function storageUrl(path: string) {
  return `${CFG.SUPABASE_URL ?? ""}/storage/v1/${path}`;
}

function storageHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: CFG.SUPABASE_SERVICE_ROLE_KEY ?? "",
    Authorization: `Bearer ${CFG.SUPABASE_SERVICE_ROLE_KEY ?? ""}`,
    ...extra,
  };
}

// Read with the service key and a cache buster: a CDN cached copy would
// otherwise hide a freshly saved file for an hour.
async function readJsonFile(file: string): Promise<unknown> {
  const res = await fetch(storageUrl(`object/${DATA_BUCKET}/${file}?t=${Date.now()}`), {
    cache: "no-store",
    headers: storageHeaders({ "Cache-Control": "no-cache" }),
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

async function writeJsonFile(file: string, data: unknown) {
  const res = await fetch(storageUrl(`object/${DATA_BUCKET}/${file}`), {
    method: "POST",
    headers: storageHeaders({
      "Content-Type": "application/json",
      "x-upsert": "true",
      "cache-control": "no-store",
    }),
    body: JSON.stringify(data, null, 2),
  });
  if (!res.ok) throw new Error(`${file} write failed: ${res.status} ${await res.text()}`);
}

async function readCustomItems(): Promise<MenuRow[]> {
  const data = await readJsonFile(MENU_FILE);
  if (!Array.isArray(data)) return [];
  return (data as MenuRow[]).filter((row) => row && typeof row.id === "string" && !!row.category);
}

async function writeCustomItems(items: MenuRow[]) {
  await writeJsonFile(MENU_FILE, items);
}

type CustomCategory = {
  id: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
};

async function readCustomCategories(): Promise<CustomCategory[]> {
  const data = await readJsonFile(CATEGORY_FILE);
  if (!Array.isArray(data)) return [];
  return (data as CustomCategory[]).filter((row) => row && typeof row.id === "string" && !!row.name_en);
}

async function writeCustomCategories(rows: CustomCategory[]) {
  await writeJsonFile(CATEGORY_FILE, rows);
}

async function uploadPhoto(file: File): Promise<string> {
  const ext = PHOTO_TYPES[file.type];
  if (!ext) throw new Error("unsupported photo type");
  if (file.size > PHOTO_MAX_BYTES) throw new Error("photo too large");
  const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await fetch(storageUrl(`object/${MENU_BUCKET}/img/${name}`), {
    method: "POST",
    headers: storageHeaders({
      "Content-Type": file.type,
      "x-upsert": "true",
      "cache-control": "public, max-age=31536000",
    }),
    body: await file.arrayBuffer(),
  });
  if (!res.ok) throw new Error(`photo upload failed: ${res.status} ${await res.text()}`);
  return `${CFG.SUPABASE_URL ?? ""}/storage/v1/object/public/${MENU_BUCKET}/img/${name}`;
}

function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "item";
}

async function menuRows(): Promise<MenuRow[]> {
  const [res, custom, images] = await Promise.all([
    rest("menu_items?select=id,name_en,name_ar,price,available,stock_qty&order=id"),
    readCustomItems(),
    readImageOverrides(),
  ]);
  if (!res.ok) throw new Error(`menu read failed: ${res.status} ${await res.text()}`);
  const rows = ((await res.json()) as MenuRow[]).map((row) =>
    images[row.id] ? { ...row, image_url: images[row.id] } : row,
  );
  return [...rows, ...custom.map((row) => ({ ...row, custom: true }))];
}

/* ---------------------------- item photos ----------------------------- */
// A replacement photo for a built-in item is kept as a small id -> url map, so
// no database column is needed. Added items carry their own image_url.

async function readImageOverrides(): Promise<Record<string, string>> {
  const data = await readJsonFile(IMAGE_FILE);
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === "string" && value) out[key] = value;
  }
  return out;
}

async function writeImageOverrides(map: Record<string, string>) {
  await writeJsonFile(IMAGE_FILE, map);
}

function photoPrefix() {
  return `${CFG.SUPABASE_URL ?? ""}/storage/v1/object/public/${MENU_BUCKET}/img/`;
}

/**
 * Deletes a replaced photo only when nothing else points at it: two items can
 * share one picture, and removing the file would break the other card.
 */
async function releasePhoto(url: string) {
  if (!url) return;
  const [items, images] = await Promise.all([readCustomItems(), readImageOverrides()]);
  const stillUsed =
    items.some((row) => row.image_url === url) || Object.values(images).some((value) => value === url);
  if (!stillUsed) await deletePhoto(url);
}

async function deletePhoto(url: string) {
  const marker = `/object/public/${MENU_BUCKET}/`;
  const at = String(url ?? "").indexOf(marker);
  if (at === -1) return;
  const key = String(url).slice(at + marker.length);
  await fetch(storageUrl(`object/${MENU_BUCKET}/${key}`), {
    method: "DELETE",
    headers: storageHeaders(),
  }).catch(() => undefined);
}

/* ------------------------------- tokens ------------------------------- */

/**
 * The admin password. No fallback on purpose: if it is not configured the
 * login refuses instead of guessing a default.
 */
function adminPassword(): string | null {
  const value = CFG.ADMIN_PASSWORD ?? "";
  return value.length ? value : null;
}

/** Optional pre-hashed password: pbkdf2$sha256$<iterations>$<salt b64>$<hash b64>. */
function passwordHash(): string | null {
  const value = CFG.ADMIN_PASSWORD_HASH ?? "";
  return value.length ? value : null;
}

/**
 * Signing key for the session cookie. No fallback to the password: a session
 * signed with the password would make one leak worth two.
 */
/**
 * The key that signs admin sessions is the session secret bound to the current
 * credential. Changing the password therefore invalidates every session that
 * was issued under the old one, so an old login cannot outlive a password
 * change and a still-open tab can never be mistaken for a fresh sign-in.
 */
function sessionSecret(): string | null {
  const value = CFG.ADMIN_SESSION_SECRET ?? "";
  if (!value.length) return null;
  const credential = passwordHash() ?? adminPassword() ?? "";
  return `${value}|${credential}`;
}

function b64ToBytes(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(text);
    const buffer = new ArrayBuffer(bin.length);
    const out = new Uint8Array(buffer);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Length-independent, branch-free comparison of two byte strings. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function pbkdf2Matches(input: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== "sha256") return false;
  const iterations = Number(parts[2]);
  if (!Number.isFinite(iterations) || iterations < 10000) return false;
  // Cloudflare Workers rejects PBKDF2 above 100,000 iterations, which would
  // turn every sign-in into a 500. Refuse the hash loudly instead.
  if (iterations > 100_000) {
    console.error("ADMIN_PASSWORD_HASH uses more than 100000 PBKDF2 iterations; regenerate it at 100000");
    return false;
  }
  const salt = b64ToBytes(parts[3]);
  const expected = b64ToBytes(parts[4]);
  if (!salt || !expected || !expected.length) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(input), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    expected.length * 8,
  );
  return sameBytes(new Uint8Array(bits), expected);
}

/**
 * Constant-time password check. Compares digests rather than the raw strings,
 * so neither the length nor the position of the first difference can be timed.
 * Uses the stored hash when one is configured, otherwise the plaintext secret.
 */
async function passwordMatches(input: string): Promise<boolean> {
  if (!input) return false;
  const hashed = passwordHash();
  if (hashed) return await pbkdf2Matches(input, hashed);
  const plain = adminPassword();
  if (!plain) return false;
  const [a, b] = await Promise.all([sha256(input), sha256(plain)]);
  return sameBytes(a, b);
}

/** True only when the login is fully configured; otherwise it must refuse. */
function adminLoginConfigured(): boolean {
  return Boolean(sessionSecret()) && Boolean(adminPassword() ?? passwordHash());
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(payload: string): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return b64url(new Uint8Array(sig));
}

async function createToken(hours = 12): Promise<string> {
  const expires = String(Date.now() + hours * 3600_000);
  const signature = await sign(expires);
  if (!signature) throw new Error("ADMIN_SESSION_SECRET is not configured");
  return `${expires}.${signature}`;
}

async function verifyToken(token: string | null): Promise<boolean> {
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = await sign(payload);
  if (!expected) return false;
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (diff !== 0) return false;
  return Number(payload) > Date.now();
}

/** The admin session cookie. HttpOnly, so page scripts can never read it. */
const ADMIN_COOKIE = "velora_admin";
const ADMIN_COOKIE_AGE = 12 * 3600; // seconds, matches createToken(12)

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function sessionCookie(token: string, maxAge: number): string {
  return `${ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

async function isAdmin(req: Request): Promise<boolean> {
  try {
    return await verifyToken(readCookie(req, ADMIN_COOKIE));
  } catch {
    return false;
  }
}

/* ------------------------------ abuse guards ------------------------------ */

/**
 * Cloudflare Turnstile: the order form sends a token, Cloudflare says whether
 * it is real. Without TURNSTILE_SECRET (local runs) the check is skipped.
 */
async function turnstileOk(token: string, ip: string): Promise<boolean> {
  const secret = CFG.TURNSTILE_SECRET ?? "";
  if (!secret) return true;
  if (!token) {
    // The widget handed the page nothing, so there is nothing to verify. Worth a
    // line: it is the difference between "the widget failed" and "the secret is
    // wrong", and both look identical to the customer.
    console.warn("turnstile: order arrived with no token");
    return false;
  }
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    });
    if (!res.ok) {
      console.warn("turnstile: siteverify http", res.status, (await res.text()).slice(0, 200));
      return false;
    }
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (data.success !== true) {
      console.warn("turnstile: siteverify rejected", JSON.stringify(data["error-codes"] ?? []), "token length", token.length);
    }
    return data.success === true;
  } catch (err) {
    console.error("turnstile check failed", err);
    return false;
  }
}

/** At most 30 orders per hour from one address, on top of the phone and global guards. */
const ORDERS_PER_HOUR = 30;

async function orderThrottled(ip: string): Promise<boolean> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const res = await rest(
    `order_attempts?select=id&ip=eq.${encodeURIComponent(ip)}&created_at=gte.${encodeURIComponent(since)}&limit=${ORDERS_PER_HOUR}`,
  );
  const used = res.ok ? ((await res.json()) as unknown[]).length : 0;
  if (used >= ORDERS_PER_HOUR) return true;
  // Record the attempt and let the table stay small.
  await rest("order_attempts", { method: "POST", body: JSON.stringify({ ip }) }).catch(() => undefined);
  await rest(`order_attempts?created_at=lt.${encodeURIComponent(since)}`, { method: "DELETE" }).catch(
    () => undefined,
  );
  return false;
}

/* ------------------------------- emails ------------------------------- */

function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n: number) {
  return `${n} EGP`;
}

function orderEmailHtml(order: Record<string, unknown>, audience: "bakery" | "customer") {
  const items = (order.items as { name: { en: string }; qty: number; price: number }[]) ?? [];
  const rows = items
    .map(
      (i) =>
        `<tr><td style="padding:4px 12px 4px 0">${i.qty} × ${esc(i.name.en)}</td><td style="padding:4px 0">${money(
          i.qty * i.price,
        )}</td></tr>`,
    )
    .join("");
  const heading =
    audience === "bakery"
      ? `New order ${order.order_number}`
      : `Thank you — your Velora order ${order.order_number}`;
  const intro =
    audience === "bakery"
      ? "A new order just came in from the website."
      : "We have your order and the bakery will be in touch on the number you gave us.";

  return `<div style="font-family:Helvetica,Arial,sans-serif;color:#2a1a1d;line-height:1.6">
  <h2 style="color:#4a1220;font-family:Georgia,serif;margin:0 0 8px">${heading}</h2>
  <p style="margin:0 0 16px">${intro}</p>
  <table style="border-collapse:collapse;margin:0 0 16px">${rows}
    <tr><td style="padding:6px 12px 0 0">Subtotal</td><td style="padding:6px 0 0">${money(
      Number(order.subtotal),
    )}</td></tr>
    <tr><td style="padding:2px 12px 0 0">Delivery</td><td style="padding:2px 0 0">${
      Number(order.delivery_fee) === 0 ? "Free" : money(Number(order.delivery_fee))
    }</td></tr>
    <tr><td style="padding:6px 12px 0 0;font-weight:bold">Total</td><td style="padding:6px 0 0;font-weight:bold">${money(
      Number(order.total),
    )}</td></tr>
  </table>
  <p style="margin:0 0 4px"><strong>${esc(order.customer_name)}</strong> · ${esc(order.phone)}</p>
  <p style="margin:0 0 4px">${
    order.fulfilment === "delivery" ? `Delivery to: ${esc(order.address)}` : "Pickup from the bakery"
  }</p>
  ${order.notes ? `<p style="margin:0 0 4px">Notes: ${esc(order.notes)}</p>` : ""}
</div>`;
}

async function sendEmail(to: string, subject: string, html: string): Promise<string | null> {
  if (!CFG.RESEND_API_KEY) {
    console.warn("resend skipped: RESEND_API_KEY not set");
    return "no email key set";
  }
  if (!to) return null;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CFG.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: CFG.ORDER_EMAIL_FROM ?? "Velora Bakery <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 160);
      console.error("resend failed", res.status, text);
      return `${res.status} ${text}`;
    }
    const sent = (await res.json().catch(() => ({}))) as { id?: string };
    console.log("resend ok", sent.id ?? "(no id)", "to", to);
    return null;
  } catch (err) {
    console.error("resend error", err);
    return `network error: ${String(err).slice(0, 100)}`;
  }
}

/** Sends the order emails and returns "sent" or "failed: <reason>", which is saved on the order. */
async function notify(order: Record<string, unknown>): Promise<string> {
  const problems: string[] = [];
  try {
    const to = CFG.ORDER_EMAIL_TO ?? "";
    if (to) {
      const e = await sendEmail(
        to,
        `New Velora order ${order.order_number} — ${money(Number(order.total))}`,
        orderEmailHtml(order, "bakery"),
      );
      if (e) problems.push(`bakery mail: ${e}`);
    } else {
      problems.push("bakery mail: no recipient set");
    }
    const customer = String(order.email ?? "").trim();
    if (customer) {
      const e = await sendEmail(
        customer,
        `Your Velora Bakery order ${order.order_number}`,
        orderEmailHtml(order, "customer"),
      );
      if (e) problems.push(`customer mail: ${e}`);
    }
  } catch (err) {
    console.error("email step failed", err);
    problems.push(`error: ${String(err).slice(0, 100)}`);
  }
  return problems.length ? `failed: ${problems.join("; ")}` : "sent";
}

/* ------------------------------- orders ------------------------------- */

/** Order numbers come from a database counter, so two orders placed at the same moment never collide. */
async function nextOrderNumber(): Promise<string> {
  const res = await rest("rpc/next_order_number", { method: "POST", body: "{}" });
  if (!res.ok) throw new Error(`order number failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as string;
}

/** Reserves units for every tracked item, atomically, in one database call. */
async function reserveStock(items: { id: string; qty: number }[]) {
  const res = await rest("rpc/reserve_stock", {
    method: "POST",
    body: JSON.stringify({ p_items: items }),
  });
  if (!res.ok) throw new Error(`stock reserve failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as { ok: boolean; id?: string; available?: number };
}

async function releaseStock(items: { id: string; qty: number }[]) {
  const res = await rest("rpc/release_stock", {
    method: "POST",
    body: JSON.stringify({ p_items: items }),
  });
  if (!res.ok) console.error("stock release failed", res.status, await res.text());
}

async function createOrder(input: Record<string, unknown>) {
  let body = input;
  const rows = await menuRows();
  const byId = new Map(rows.map((r) => [r.id, r]));

  const incoming = Array.isArray(body.items) ? (body.items as { id?: string; qty?: number }[]) : [];
  if (incoming.length > 40) return json({ error: "Too many items in one order." }, 400);
  const items = [];
  const seen = new Set<string>();
  for (const raw of incoming) {
    if (raw?.id && seen.has(String(raw.id))) continue;
    if (raw?.id) seen.add(String(raw.id));
    const row = raw?.id ? byId.get(raw.id) : undefined;
    if (!row || row.available === false) continue;
    const qty = Math.max(1, Math.min(99, Number(raw?.qty) || 0));
    items.push({
      id: row.id,
      name: { en: row.name_en ?? row.id, ar: row.name_ar ?? row.name_en ?? row.id },
      price: Number(row.price ?? 0),
      qty,
    });
  }
  if (!items.length) return json({ error: "Your basket is empty." }, 400);

  const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  body = {
    ...body,
    email: clip(body.email, 120),
    address: clip(body.address, 300),
    notes: clip(body.notes, 500),
    date: clip(body.date, 20),
    slot: clip(body.slot, 40),
  };
  const customerName = clip(body.customerName, 80);
  const rawPhone = clip(body.phone, 30);
  const fulfilment = body.fulfilment === "pickup" ? "pickup" : "delivery";
  if (!customerName || !rawPhone) return json({ error: "Name and phone are required." }, 400);
  const phone = normalizeEgPhone(rawPhone);
  if (!phone) {
    return json(
      {
        error:
          body.locale === "ar"
            ? "اكتب رقم موبايل صحيح"
            : "Enter a valid phone number",
        code: "phone",
      },
      400,
    );
  }
  if (fulfilment === "delivery" && !String(body.address ?? "").trim()) {
    return json({ error: "Delivery address is required." }, 400);
  }

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const area = String(body.area ?? "").trim();
  const fee = fulfilment === "pickup" ? 0 : ZONES[area];
  if (fulfilment === "delivery" && fee === undefined) {
    return json({ error: "Please choose your delivery area." }, 400);
  }
  if (subtotal < MINIMUM_ORDER) {
    return json(
      {
        error:
          body.locale === "ar"
            ? `الحد الأدنى للطلب ${MINIMUM_ORDER} ج.م.`
            : `Minimum order is ${MINIMUM_ORDER} EGP.`,
        code: "minimum",
      },
      400,
    );
  }

  // Spam guard and double-tap guard (one cheap read of the last 10 minutes).
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const recentRes = await rest(
    `orders?select=id,order_number,phone,total,items,created_at&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=60`,
  );
  if (recentRes.ok) {
    const recent = (await recentRes.json()) as Record<string, unknown>[];
    const sig = JSON.stringify(items.map((i) => [i.id, i.qty]).sort());
    const dupe = recent.find(
      (r) =>
        r.phone === phone &&
        Date.now() - new Date(String(r.created_at)).getTime() < 90_000 &&
        JSON.stringify(((r.items as { id: string; qty: number }[]) ?? []).map((i) => [i.id, i.qty]).sort()) === sig,
    );
    if (dupe) {
      const full = await rest(`orders?select=*&id=eq.${encodeURIComponent(String(dupe.id))}&limit=1`);
      const [row] = full.ok ? ((await full.json()) as Record<string, unknown>[]) : [];
      if (row) {
        // The double-tap answer only has to reach the customer's own
        // confirmation page, which needs the order number and its key. The full
        // record would hand a stranger's name, phone, address and notes to
        // anyone who guesses a phone number and the same basket inside the
        // 90-second window.
        const pub = rowToOrder(row);
        return json(
          { order: { id: pub.id, orderNumber: pub.orderNumber, total: pub.total }, duplicate: true },
          200,
        );
      }
    }
    const samePhone = recent.filter((r) => r.phone === phone).length;
    if (samePhone >= 5 || recent.length >= 50) {
      return json({ error: "We are getting a lot of orders right now. Please try again in a few minutes." }, 429);
    }
  }

  // The order's primary key doubles as its idempotency key. The browser makes
  // one per basket and reuses it if it has to send the same order again, so two
  // copies of one submission that arrive at the same moment collide on the
  // primary key instead of both becoming orders. Anything that is not a UUID
  // gets a fresh key, which is the old behaviour.
  const wantedId = String(body.requestId ?? "").trim().toLowerCase();
  const orderId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    wantedId,
  )
    ? wantedId
    : crypto.randomUUID();

  // Stock: one atomic database call reserves every tracked item, so two
  // customers ordering the last unit at the same time cannot both win.
  const stockLine = items.map((i) => ({ id: i.id, qty: i.qty }));
  const reserved = await reserveStock(stockLine);
  if (!reserved.ok) {
    const short = items.find((i) => i.id === reserved.id);
    const available = Math.max(0, Number(reserved.available ?? 0));
    return json(
      {
        error: `Only ${available} left of ${short?.name.en ?? reserved.id}.`,
        code: "stock",
        itemId: reserved.id,
        itemName: short?.name.en ?? reserved.id,
        available,
      },
      409,
    );
  }

  // From here to the insert the stock is already taken. Anything that goes
  // wrong has to give it back, or the item stays short with no order to show
  // for it: a tracked item with one or two left closes itself that way.
  let orderNumber: string;
  let saved: Record<string, unknown> = {};
  let inserted = false;
  try {
    orderNumber = await nextOrderNumber();
  } catch (err) {
    await releaseStock(stockLine);
    throw err;
  }
  const order = {
    id: orderId,
    order_number: orderNumber,
    status: "new",
    customer_name: customerName,
    phone,
    email: String(body.email ?? "").trim() || null,
    fulfilment,
    address: String(body.address ?? "").trim() || null,
    area: area || null,
    delivery_date: String(body.date ?? "").trim() || null,
    delivery_slot: String(body.slot ?? "").trim() || null,
    notes: String(body.notes ?? "").trim() || null,
    items,
    subtotal,
    delivery_fee: fee ?? 0,
    total: subtotal + (fee ?? 0),
    locale: "en", // English only for now (was: body.locale === "ar" ? "ar" : "en")
  };

  try {
    const res = await rest("orders", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(order),
    });
    if (res.status === 409) {
      // This is the same submission arriving twice at once, and the other copy
      // won. Hand back that order, and give this copy's reservation back
      // because the order it was taken for is not going to exist. The phone
      // check keeps a guessed id from answering with a stranger's order.
      const again = await rest(
        `orders?select=*&id=eq.${encodeURIComponent(orderId)}&limit=1`,
      );
      const [row] = again.ok ? ((await again.json()) as Record<string, unknown>[]) : [];
      if (row && row.phone === phone) {
        await releaseStock(stockLine);
        const pub = rowToOrder(row);
        return json(
          { order: { id: pub.id, orderNumber: pub.orderNumber, total: pub.total }, duplicate: true },
          200,
        );
      }
    }
    if (!res.ok) throw new Error(`insert failed: ${res.status} ${await res.text()}`);
    inserted = true;
    saved = ((await res.json()) as Record<string, unknown>[])[0] ?? {};
  } catch (err) {
    // A thrown fetch (network blip, Worker killed) used to skip the release
    // entirely. Only release when the row was never written, so a failure
    // after a successful insert cannot hand stock back for an order that
    // exists.
    if (!inserted) await releaseStock(stockLine);
    throw err;
  }

  const emailStatus = await notify(saved);
  saved.email_status = emailStatus;
  // Best effort: if this write fails the order is still safe, only the flag is lost.
  await rest(`orders?id=eq.${encodeURIComponent(String(saved.id))}`, {
    method: "PATCH",
    body: JSON.stringify({ email_status: emailStatus }),
  }).catch(() => undefined);

  return json(
    {
      order: {
        id: saved.id,
        orderNumber: saved.order_number,
        createdAt: saved.created_at,
        status: saved.status,
        customerName: saved.customer_name,
        phone: saved.phone,
        email: saved.email ?? undefined,
        fulfilment: saved.fulfilment,
        address: saved.address ?? undefined,
        area: saved.area ?? undefined,
        date: saved.delivery_date ?? undefined,
        slot: saved.delivery_slot ?? undefined,
        notes: saved.notes ?? undefined,
        items: saved.items,
        subtotal: saved.subtotal,
        deliveryFee: saved.delivery_fee,
        total: saved.total,
        locale: saved.locale,
      },
    },
    201,
  );
}

function rowToOrder(row: Record<string, unknown>) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    createdAt: row.created_at,
    status: row.status,
    customerName: row.customer_name,
    phone: row.phone,
    email: row.email ?? undefined,
    fulfilment: row.fulfilment,
    address: row.address ?? undefined,
    area: row.area ?? undefined,
    date: row.delivery_date ?? undefined,
    slot: row.delivery_slot ?? undefined,
    notes: row.notes ?? undefined,
    items: row.items,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
    locale: row.locale,
    emailStatus: row.email_status ?? undefined,
  };
}

/* ---------------------------- two-factor ----------------------------- */

/**
 * The TOTP secret lives in the private data bucket, not in an env var, so she
 * can enrol herself from the admin page without anyone redeploying. Two-factor
 * is only required once `enabled` is true, which happens after she confirms a
 * code from her own phone; until then the password alone still signs her in.
 */
type TwoFactor = { secret?: string; pending?: string; enabled?: boolean; enrolledAt?: string; lastStep?: number };

async function readTwoFactor(): Promise<TwoFactor> {
  const data = await readJsonFile(TWO_FA_FILE);
  return data && typeof data === "object" ? (data as TwoFactor) : {};
}

async function writeTwoFactor(value: TwoFactor) {
  await writeJsonFile(TWO_FA_FILE, value);
}

/* --------------------------- activity log ---------------------------- */
// Table first (admin_activity, created by supabase/admin-activity.sql). Until
// that table exists the entries go to a capped JSON file, so the log works from
// the first deploy and upgrades itself the moment she pastes the SQL.

type ActivityEntry = { at: string; kind: string; detail: string; ip?: string };

async function logActivity(kind: string, detail: string, req: Request) {
  const ip = (req.headers.get("cf-connecting-ip") ?? "").slice(0, 64);
  const row = { kind, detail: detail.slice(0, 300), ip };
  try {
    const res = await rest("admin_activity", { method: "POST", body: JSON.stringify(row) });
    if (res.ok) return;
  } catch {
    /* table missing: fall through to the file */
  }
  try {
    const data = await readJsonFile(ACTIVITY_FILE);
    const entries: ActivityEntry[] = Array.isArray(data) ? (data as ActivityEntry[]) : [];
    entries.push({ at: new Date().toISOString(), ...row });
    await writeJsonFile(ACTIVITY_FILE, entries.slice(-200));
  } catch {
    /* never let the log break the action it records */
  }
}

async function readActivity(limit = 50): Promise<{ entries: ActivityEntry[]; source: string }> {
  try {
    const res = await rest(`admin_activity?select=created_at,kind,detail,ip&order=created_at.desc&limit=${limit}`);
    if (res.ok) {
      const rows = (await res.json()) as { created_at: string; kind: string; detail: string; ip: string }[];
      return {
        entries: rows.map((r) => ({ at: r.created_at, kind: r.kind, detail: r.detail, ip: r.ip })),
        source: "table",
      };
    }
  } catch {
    /* table missing: read the file instead */
  }
  const data = await readJsonFile(ACTIVITY_FILE);
  const entries = Array.isArray(data) ? (data as ActivityEntry[]) : [];
  return { entries: entries.slice(-limit).reverse(), source: "file" };
}

/* -------------------------------- router ------------------------------- */

type PagesContext<E> = { request: Request; env: E };

export const onRequest = async (context: PagesContext<Env>): Promise<Response> => {
  CFG = context.env ?? {};
  const req = context.request;
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "");
  const segments = path.split("/").filter(Boolean);

  try {
    // /admin/login
    if (segments[0] === "admin" && segments[1] === "login" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const password = String((body as { password?: string }).password ?? "");
      const code = String((body as { code?: string }).code ?? "").replace(/\D/g, "").slice(0, 8);
      // Fail closed before anything else: with no password and no session
      // secret there is no safe way to sign anyone in, so the login stays shut
      // rather than guessing a default.
      if (!adminLoginConfigured()) {
        console.error("admin login refused: ADMIN_PASSWORD/ADMIN_PASSWORD_HASH or ADMIN_SESSION_SECRET missing");
        return json({ error: "Admin sign-in is unavailable right now.", code: "unconfigured" }, 503);
      }
      // Lockout: 5 wrong passwords from one address in 15 minutes pauses that
      // address for the rest of the window. It unlocks by itself; the right
      // address is never locked out for good and nobody else is affected.
      const ip = (req.headers.get("cf-connecting-ip") ?? "unknown").slice(0, 64);
      const since = new Date(Date.now() - 15 * 60_000).toISOString();
      const tries = await rest(
        `login_attempts?select=id&ip=eq.${encodeURIComponent(ip)}&created_at=gte.${encodeURIComponent(since)}&limit=10`,
      );
      const failed = tries.ok ? ((await tries.json()) as unknown[]).length : 0;
      if (failed >= 5) {
        return json({ error: "Too many wrong passwords. Try again in 15 minutes.", code: "locked" }, 429);
      }
      if (!(await passwordMatches(password))) {
        await rest("login_attempts", { method: "POST", body: JSON.stringify({ ip }) }).catch(() => undefined);
        await logActivity("login_failed", "wrong password", req);
        return json({ error: "Wrong password" }, 401);
      }
      // Two-factor only applies once she has enrolled and confirmed a code from
      // her own phone. A wrong code counts against the same lockout as a wrong
      // password, so six digits cannot be brute-forced.
      const twoFactor = await readTwoFactor();
      if (twoFactor.enabled && twoFactor.secret) {
        if (!code) {
          return json(
            { error: "Enter the 6-digit code from your authenticator app.", code: "totp_required" },
            401,
          );
        }
        const step = await verifyTotpStep(twoFactor.secret, code);
        const usedStep = Number(twoFactor.lastStep ?? 0);
        // step < 0 is a wrong code; step <= usedStep is a code that already
        // signed someone in, so it is refused even inside its window.
        if (step < 0 || step <= usedStep) {
          await rest("login_attempts", { method: "POST", body: JSON.stringify({ ip }) }).catch(() => undefined);
          await logActivity(
            "login_failed",
            step < 0 ? "wrong two-factor code" : "two-factor code already used",
            req,
          );
          return json(
            { error: "That code is not right. Check your app and try the current one.", code: "totp_invalid" },
            401,
          );
        }
        // Record the accepted step before the session exists, so a code cannot
        // be replayed. A failed write here costs the replay guard, not the login.
        await writeTwoFactor({ ...twoFactor, lastStep: step }).catch(() => undefined);
      }
      const token = await createToken();
      await logActivity("login_ok", twoFactor.enabled ? "password + authenticator code" : "password only", req);
      return json({ ok: true, twoFactor: Boolean(twoFactor.enabled) }, 200, {
        "Set-Cookie": sessionCookie(token, ADMIN_COOKIE_AGE),
      });
    }

    if (segments[0] === "admin" && segments[1] === "logout") {
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }

    // Two-factor status, enrolment and removal. All of it needs a session.
    if (segments[0] === "admin" && segments[1] === "2fa") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);

      if (segments.length === 2 && req.method === "GET") {
        const state = await readTwoFactor();
        return json({ enabled: Boolean(state.enabled), enrolledAt: state.enrolledAt ?? null });
      }

      if (segments[2] === "start" && req.method === "POST") {
        const state = await readTwoFactor();
        if (state.enabled) return json({ error: "Two-factor is already on.", code: "already" }, 400);
        const secret = newTotpSecret();
        // Kept as pending until she confirms a code, so a half-finished setup
        // can never lock her out.
        await writeTwoFactor({ ...state, pending: secret, enabled: false });
        await logActivity("2fa_setup_started", "setup key shown", req);
        return json({
          secret,
          setupKey: formatSetupKey(secret),
          otpauth: otpauthUrl(secret, "velorabakery.com", "Velora Bakery"),
        });
      }

      if (segments[2] === "confirm" && req.method === "POST") {
        const body = (await req.json().catch(() => ({}))) as { code?: string };
        const state = await readTwoFactor();
        if (state.enabled) return json({ error: "Two-factor is already on.", code: "already" }, 400);
        if (!state.pending) return json({ error: "Start the setup again.", code: "no_pending" }, 400);
        if (!(await verifyTotp(state.pending, String(body.code ?? "")))) {
          return json({ error: "That code is not right. Check the app and try the current one.", code: "totp_invalid" }, 400);
        }
        await writeTwoFactor({
          secret: state.pending,
          enabled: true,
          enrolledAt: new Date().toISOString(),
        });
        await logActivity("2fa_enabled", "enrolled from the admin page", req);
        return json({ ok: true, enabled: true });
      }

      if (segments[2] === "disable" && req.method === "POST") {
        const body = (await req.json().catch(() => ({}))) as { code?: string };
        const state = await readTwoFactor();
        if (!state.enabled) return json({ ok: true, enabled: false });
        if (!(await verifyTotp(String(state.secret ?? ""), String(body.code ?? "")))) {
          return json({ error: "Enter the current code to turn two-factor off.", code: "totp_invalid" }, 400);
        }
        await writeTwoFactor({ enabled: false });
        await logActivity("2fa_disabled", "turned off from the admin page", req);
        return json({ ok: true, enabled: false });
      }
    }

    if (segments[0] === "admin" && segments[1] === "activity" && req.method === "GET") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const log = await readActivity(60);
      return json(log);
    }

    // /menu
    if (segments[0] === "menu" && segments.length === 1 && req.method === "GET") {
      const [menu, categories] = await Promise.all([menuRows(), readCustomCategories()]);
      return json({ menu, categories });
    }

    if (segments[0] === "menu" && req.method === "PATCH") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const id = String(body.id ?? "");
      if (!id) return json({ error: "Missing item id" }, 400);
      const patch: Record<string, unknown> = {};
      if (body.price !== undefined) {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0) return json({ error: "Invalid price" }, 400);
        patch.price = Math.round(price);
      }
      if (body.available !== undefined) patch.available = Boolean(body.available);
      if (body.stock_qty !== undefined) {
        if (body.stock_qty === null || body.stock_qty === "") {
          patch.stock_qty = null;
        } else {
          const qty = Number(body.stock_qty);
          if (!Number.isFinite(qty) || qty < 0) return json({ error: "Invalid quantity" }, 400);
          patch.stock_qty = Math.round(qty);
        }
      }
      if (typeof body.name_en === "string" && body.name_en.trim()) patch.name_en = body.name_en.trim();
      if (typeof body.name_ar === "string" && body.name_ar.trim()) patch.name_ar = body.name_ar.trim();
      let newPhoto: string | null = null;
      if (typeof body.image_url === "string" && body.image_url.startsWith(photoPrefix())) {
        newPhoto = body.image_url;
        patch.image_url = newPhoto;
      }

      // What to write in the activity log: the fields she actually changed.
      const changes: string[] = [];
      if (patch.price !== undefined) changes.push(`price ${patch.price}`);
      if (patch.available !== undefined) changes.push(patch.available ? "available" : "unavailable");
      if (patch.stock_qty !== undefined) changes.push(`stock ${patch.stock_qty ?? "none"}`);
      if (patch.name_en !== undefined) changes.push(`name "${patch.name_en}"`);
      if (patch.name_ar !== undefined) changes.push("Arabic name");
      if (newPhoto) changes.push("photo replaced");
      const changeText = `${id}: ${changes.join(", ") || "no change"}`;

      // Items added from the admin form are not in the table: they live in the
      // Storage file, so price / stock / availability edits go there.
      const items = await readCustomItems();
      const customItem = items.find((row) => row.id === id);
      if (customItem) {
        const next: MenuRow = { ...customItem };
        if (patch.price !== undefined) next.price = patch.price as number;
        if (patch.available !== undefined) next.available = patch.available as boolean;
        if (patch.stock_qty !== undefined) next.stock_qty = patch.stock_qty as number | null;
        if (patch.name_en !== undefined) next.name_en = patch.name_en as string;
        if (patch.name_ar !== undefined) next.name_ar = patch.name_ar as string;
        if (newPhoto) next.image_url = newPhoto;
        await writeCustomItems(items.map((row) => (row.id === id ? next : row)));
        if (newPhoto && customItem.image_url && customItem.image_url !== newPhoto) {
          await releasePhoto(customItem.image_url);
        }
        await logActivity("item_changed", changeText, req);
        return json({ ok: true });
      }

      // Built-in item: a new photo is kept in the small id -> url map.
      if (newPhoto) {
        const images = await readImageOverrides();
        const previous = images[id];
        images[id] = newPhoto;
        await writeImageOverrides(images);
        if (previous && previous !== newPhoto) await releasePhoto(previous);
      }

      // The table has no image column: only send the fields it really has.
      const { image_url: _photo, ...tablePatch } = patch;
      if (Object.keys(tablePatch).length === 0) {
        if (changes.length) await logActivity("item_changed", changeText, req);
        return json({ ok: true });
      }
      const res = await rest(`menu_items?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ ...tablePatch, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error(`menu update failed: ${res.status} ${await res.text()}`);
      await logActivity("item_changed", changeText, req);
      return json({ ok: true });
    }

    // Add a menu item with its own photo. Admin only, form upload.
    if (segments[0] === "menu" && segments.length === 1 && req.method === "POST") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const type = req.headers.get("content-type") ?? "";
      if (!type.includes("multipart/form-data")) return json({ error: "Expected a form upload" }, 415);
      if (Number(req.headers.get("content-length") ?? 0) > 8_000_000) {
        return json({ error: "That photo is too large. Please use one under 5 MB." }, 413);
      }
      const form = await req.formData();
      const nameEn = String(form.get("name_en") ?? "").trim();
      const nameAr = String(form.get("name_ar") ?? "").trim();
      const category = String(form.get("category") ?? "").trim();
      const newCategoryEn = String(form.get("new_category_name_en") ?? "").trim();
      const newCategoryAr = String(form.get("new_category_name_ar") ?? "").trim();
      const newCategoryBlurb = String(form.get("new_category_description") ?? "").trim();
      const descriptionEn = String(form.get("description_en") ?? "").trim();
      const descriptionAr = String(form.get("description_ar") ?? "").trim();
      const badgeRaw = String(form.get("badge") ?? "").trim();
      const price = Number(form.get("price"));
      const photo = form.get("photo");
      if (!nameEn) return json({ error: "Give the item a name." }, 400);
      const categories = await readCustomCategories();
      let newCategory: CustomCategory | null = null;
      let categoryId = category;
      if (category === "__new__") {
        if (!newCategoryEn) return json({ error: "Give the new category a name." }, 400);
        let base = slugify(newCategoryEn);
        const taken = new Set([...CATEGORIES, ...categories.map((row) => row.id)]);
        let candidate = base;
        let n = 2;
        while (taken.has(candidate)) candidate = `${base}-${n++}`;
        newCategory = {
          id: candidate,
          name_en: newCategoryEn,
          name_ar: newCategoryAr,
          description_en: newCategoryBlurb,
          description_ar: "",
        };
        categoryId = candidate;
      } else if (!CATEGORIES.includes(category) && !categories.some((row) => row.id === category)) {
        return json({ error: "Choose a category." }, 400);
      }
      if (!Number.isFinite(price) || price <= 0) return json({ error: "Enter a price in EGP." }, 400);
      if (!(photo instanceof File) || !photo.size) return json({ error: "Add a photo." }, 400);
      if (!PHOTO_TYPES[photo.type]) {
        return json({ error: "Use a JPG, PNG or WebP photo." }, 415);
      }
      if (photo.size > PHOTO_MAX_BYTES) return json({ error: "That photo is too large. Please use one under 5 MB." }, 413);

      const imageUrl = await uploadPhoto(photo);
      const items = await readCustomItems();
      let id = slugify(nameEn);
      if (items.some((row) => row.id === id)) id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
      const item: MenuRow = {
        id,
        category: categoryId,
        name_en: nameEn,
        name_ar: nameAr,
        description_en: descriptionEn,
        description_ar: descriptionAr,
        price: Math.round(price),
        available: true,
        stock_qty: null,
        image_url: imageUrl,
        badge: badgeRaw === "new" || badgeRaw === "bestseller" ? badgeRaw : null,
        sort: 500,
      };
      await writeCustomItems([...items, item]);
      if (newCategory) {
        await writeCustomCategories([...categories, newCategory]);
        await logActivity("category_added", `${newCategory.id} (${newCategory.name_en})`, req);
      }
      await logActivity("item_added", `${item.id} (${nameEn}) ${Math.round(price)} EGP`, req);
      return json({ ok: true, item, category: newCategory }, 201);
    }

    // Upload a replacement photo for an existing item. Admin only.
    if (segments[0] === "menu" && segments[1] === "photo" && req.method === "POST") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const type = req.headers.get("content-type") ?? "";
      if (!type.includes("multipart/form-data")) return json({ error: "Expected a form upload" }, 415);
      if (Number(req.headers.get("content-length") ?? 0) > 8_000_000) {
        return json({ error: "That photo is too large. Please use one under 5 MB." }, 413);
      }
      const form = await req.formData();
      const photo = form.get("photo");
      if (!(photo instanceof File) || !photo.size) return json({ error: "Add a photo." }, 400);
      if (!PHOTO_TYPES[photo.type]) return json({ error: "Use a JPG, PNG or WebP photo." }, 415);
      if (photo.size > PHOTO_MAX_BYTES) return json({ error: "That photo is too large. Please use one under 5 MB." }, 413);
      const url = await uploadPhoto(photo);
      await logActivity("photo_uploaded", `${String(form.get("id") ?? "") || "item"} new photo file`, req);
      return json({ ok: true, url }, 201);
    }

    // Create a category on its own, so the item form can keep whatever is typed.
    if (segments[0] === "menu" && segments[1] === "category" && req.method === "POST") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const nameEn = String(body.name_en ?? "").trim().slice(0, 40);
      const nameAr = String(body.name_ar ?? "").trim().slice(0, 40);
      const description = String(body.description_en ?? "").trim().slice(0, 80);
      if (!nameEn) return json({ error: "Give the category a name." }, 400);
      const categories = await readCustomCategories();
      const taken = new Set([...CATEGORIES, ...categories.map((row) => row.id)]);
      const base = slugify(nameEn);
      let id = base;
      let n = 2;
      while (taken.has(id)) id = `${base}-${n++}`;
      const category: CustomCategory = {
        id,
        name_en: nameEn,
        name_ar: nameAr,
        description_en: description,
        description_ar: "",
      };
      await writeCustomCategories([...categories, category]);
      await logActivity("category_added", `${category.id} (${nameEn})`, req);
      return json({ ok: true, category }, 201);
    }

    // Remove a category added from the admin form, only while it is empty.
    if (segments[0] === "menu" && segments[1] === "category" && req.method === "DELETE") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json({ error: "Missing category id" }, 400);
      const [categories, items] = await Promise.all([readCustomCategories(), readCustomItems()]);
      if (!categories.some((row) => row.id === id)) {
        return json({ error: "Only categories added from the admin form can be removed here." }, 404);
      }
      const count = items.filter((row) => row.category === id).length;
      if (count > 0) {
        return json(
          {
            error: `This category still has ${count} item${count === 1 ? "" : "s"}. Remove them first, then delete the category.`,
            code: "not_empty",
          },
          400,
        );
      }
      await writeCustomCategories(categories.filter((row) => row.id !== id));
      await logActivity("category_removed", id, req);
      return json({ ok: true });
    }

    // Remove an item that was added from the admin form, and its photo.
    if (segments[0] === "menu" && segments.length === 1 && req.method === "DELETE") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const id = url.searchParams.get("id") ?? "";
      if (!id) return json({ error: "Missing item id" }, 400);
      const items = await readCustomItems();
      const target = items.find((row) => row.id === id);
      if (!target) return json({ error: "Only items added from this form can be removed here." }, 404);
      await writeCustomItems(items.filter((row) => row.id !== id));
      // Its photo goes only if no other item still uses the same file.
      await releasePhoto(String(target.image_url ?? ""));
      await logActivity("item_removed", `${id} (${target.name_en ?? id})`, req);
      return json({ ok: true });
    }

    // /orders
    if (segments[0] === "orders" && segments.length === 1 && req.method === "POST") {
      if (Number(req.headers.get("content-length") ?? 0) > 30_000) return json({ error: "Request too large" }, 413);
      const payload = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const ip = (req.headers.get("cf-connecting-ip") ?? "unknown").slice(0, 64);
      if (!(await turnstileOk(String(payload.turnstileToken ?? ""), ip))) {
        return json(
          {
            error: "We could not confirm you are a person. Please try again.",
            code: "captcha",
          },
          400,
        );
      }
      if (await orderThrottled(ip)) {
        return json(
          {
            error: "Too many orders from this connection. Please try again in a little while.",
            code: "throttle",
          },
          429,
        );
      }
      return await createOrder(payload);
    }

    if (segments[0] === "orders" && segments.length === 1 && req.method === "GET") {
      if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
      const res = await rest("orders?select=*&order=created_at.desc&limit=200");
      if (!res.ok) throw new Error(`orders read failed: ${res.status} ${await res.text()}`);
      const rows = (await res.json()) as Record<string, unknown>[];
      return json({ orders: rows.map(rowToOrder), mode: "supabase" });
    }

    // /orders/<number>
    if (segments[0] === "orders" && segments[1]) {
      const number = decodeURIComponent(segments[1]);

      if (req.method === "GET") {
        const res = await rest(
          `orders?select=*&order_number=eq.${encodeURIComponent(number)}&limit=1`,
        );
        if (!res.ok) throw new Error(`order read failed: ${res.status}`);
        const rows = (await res.json()) as Record<string, unknown>[];
        // The order id (a random UUID) is the key: order numbers are guessable.
        const key = url.searchParams.get("key") ?? "";
        if (!rows.length || !key || String(rows[0].id) !== key) return json({ error: "Not found" }, 404);
        {
          const { emailStatus: _hidden, ...pub } = rowToOrder(rows[0]);
          return json({ order: pub });
        }
      }

      if (req.method === "PATCH") {
        if (!(await isAdmin(req))) return json({ error: "Unauthorized" }, 401);
        const body = (await req.json().catch(() => ({}))) as { status?: string };
        const status = String(body.status ?? "");
        if (!STATUSES.includes(status)) return json({ error: "Unknown status" }, 400);

        const before = await rest(
          `orders?select=status,items&order_number=eq.${encodeURIComponent(number)}&limit=1`,
        );
        const rows = before.ok ? ((await before.json()) as Record<string, unknown>[]) : [];
        const previous = rows.length ? String(rows[0].status ?? "") : "";

        const res = await rest(`orders?order_number=eq.${encodeURIComponent(number)}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
        if (!res.ok) throw new Error(`status update failed: ${res.status} ${await res.text()}`);

        // Cancelling an order gives its units back to the shelf, once.
        if (status === "cancelled" && previous && previous !== "cancelled") {
          const items = (rows[0].items as { id: string; qty: number }[] | undefined) ?? [];
          await releaseStock(items.map((i) => ({ id: i.id, qty: Number(i.qty) || 0 })));
        }

        await logActivity("order_status", `${number} ${previous || "?"} → ${status}`, req);
        return json({ ok: true, status });
      }
    }

    return json({ error: "Not found" }, 404);
  } catch (err) {
    console.error("velora-api error", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};
