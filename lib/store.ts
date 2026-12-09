import "server-only";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs/promises";
import path from "node:path";
import { menu as staticMenu, categories as staticCategories } from "./menu";
import type { MenuItem, Category } from "./menu";
import type { Order, OrderStatus } from "./types";

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

export const usingSupabase = Boolean(supabaseUrl && serviceKey);

function db() {
  if (!usingSupabase) throw new Error("Supabase is not configured");
  return createClient(supabaseUrl as string, serviceKey as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Serverless hosts (Netlify, Vercel) give a read-only filesystem apart from /tmp,
// so local mode writes there. Production should use Supabase.
const dataDir =
  process.env.VELORA_DATA_DIR ||
  (process.env.NETLIFY || process.env.VERCEL ? "/tmp/velora-data" : path.join(process.cwd(), "data"));
const ordersFile = path.join(dataDir, "orders.json");
const menuFile = path.join(dataDir, "menu-overrides.json");

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

/* ------------------------------- orders ------------------------------- */

function rowToOrder(row: Record<string, unknown>): Order {
  return {
    id: String(row.id ?? row.order_number),
    orderNumber: String(row.order_number),
    createdAt: String(row.created_at),
    status: (row.status as OrderStatus) ?? "new",
    customerName: String(row.customer_name ?? ""),
    phone: String(row.phone ?? ""),
    email: row.email ? String(row.email) : undefined,
    fulfilment: (row.fulfilment as "delivery" | "pickup") ?? "delivery",
    address: row.address ? String(row.address) : undefined,
    area: row.area ? String(row.area) : undefined,
    date: row.delivery_date ? String(row.delivery_date) : undefined,
    slot: row.delivery_slot ? String(row.delivery_slot) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    items: (row.items as Order["items"]) ?? [],
    subtotal: Number(row.subtotal ?? 0),
    deliveryFee: Number(row.delivery_fee ?? 0),
    total: Number(row.total ?? 0),
    locale: (row.locale as Order["locale"]) ?? "en",
  };
}

export async function listOrders(): Promise<Order[]> {
  if (usingSupabase) {
    const { data, error } = await db()
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map(rowToOrder);
  }
  const orders = await readJson<Order[]>(ordersFile, []);
  return orders.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getOrderByNumber(orderNumber: string): Promise<Order | null> {
  if (usingSupabase) {
    const { data, error } = await db()
      .from("orders")
      .select("*")
      .eq("order_number", orderNumber)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? rowToOrder(data) : null;
  }
  const orders = await readJson<Order[]>(ordersFile, []);
  return orders.find((o) => o.orderNumber === orderNumber) ?? null;
}

export async function nextOrderNumber(): Promise<string> {
  const now = new Date();
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  const todays = (await listOrders()).filter((o) => o.orderNumber.includes(`-${stamp}-`)).length;
  return `VB-${stamp}-${String(todays + 1).padStart(3, "0")}`;
}

export async function createOrder(order: Order): Promise<Order> {
  if (usingSupabase) {
    const { error } = await db().from("orders").insert({
      order_number: order.orderNumber,
      status: order.status,
      customer_name: order.customerName,
      phone: order.phone,
      email: order.email ?? null,
      fulfilment: order.fulfilment,
      address: order.address ?? null,
      area: order.area ?? null,
      delivery_date: order.date ?? null,
      delivery_slot: order.slot ?? null,
      notes: order.notes ?? null,
      items: order.items,
      subtotal: order.subtotal,
      delivery_fee: order.deliveryFee,
      total: order.total,
      locale: order.locale,
    });
    if (error) throw new Error(error.message);
    return order;
  }
  const orders = await readJson<Order[]>(ordersFile, []);
  orders.push(order);
  await writeJson(ordersFile, orders);
  return order;
}

export async function updateOrderStatus(orderNumber: string, status: OrderStatus): Promise<void> {
  if (usingSupabase) {
    const { error } = await db().from("orders").update({ status }).eq("order_number", orderNumber);
    if (error) throw new Error(error.message);
    return;
  }
  const orders = await readJson<Order[]>(ordersFile, []);
  const next = orders.map((o) => (o.orderNumber === orderNumber ? { ...o, status } : o));
  await writeJson(ordersFile, next);
}

/* -------------------------------- menu -------------------------------- */

type MenuOverride = { price?: number; available?: boolean; name_en?: string; name_ar?: string };

async function overrides(): Promise<Record<string, MenuOverride>> {
  if (usingSupabase) {
    const { data, error } = await db().from("menu_items").select("*");
    if (error) throw new Error(error.message);
    const map: Record<string, MenuOverride> = {};
    for (const row of data ?? []) {
      map[String(row.id)] = {
        price: row.price ?? undefined,
        available: row.available ?? undefined,
        name_en: row.name_en ?? undefined,
        name_ar: row.name_ar ?? undefined,
      };
    }
    return map;
  }
  return readJson<Record<string, MenuOverride>>(menuFile, {});
}

export async function getMenu(): Promise<MenuItem[]> {
  let map: Record<string, MenuOverride> = {};
  try {
    map = await overrides();
  } catch {
    map = {};
  }
  return staticMenu.map((item) => {
    const o = map[item.id];
    if (!o) return item;
    return {
      ...item,
      price: typeof o.price === "number" ? o.price : item.price,
      available: typeof o.available === "boolean" ? o.available : item.available,
      name: { en: o.name_en || item.name.en, ar: o.name_ar || item.name.ar },
    };
  });
}

export async function getCategories(): Promise<Category[]> {
  return staticCategories;
}

export async function updateMenuItem(
  id: string,
  patch: { price?: number; available?: boolean; name_en?: string; name_ar?: string },
): Promise<void> {
  if (usingSupabase) {
    const { error } = await db()
      .from("menu_items")
      .upsert({ id, ...patch }, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return;
  }
  const current = await readJson<Record<string, MenuOverride>>(menuFile, {});
  current[id] = { ...current[id], ...patch };
  await writeJson(menuFile, current);
}

/* ---------------------- order attempt throttle ---------------------- */
/* One row per order attempt, so the API can cap orders per address per hour.
   Same table the Cloudflare Pages Function uses. */

export async function countOrderAttempts(ip: string, sinceIso: string): Promise<number> {
  if (!usingSupabase) return 0;
  const { count } = await db()
    .from("order_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .gte("created_at", sinceIso);
  return count ?? 0;
}

export async function recordOrderAttempt(ip: string): Promise<void> {
  if (!usingSupabase) return;
  await db().from("order_attempts").insert({ ip });
}
