import { normalizeEgPhone } from "@/lib/phone";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { createOrder, getMenu, listOrders, nextOrderNumber, usingSupabase } from "@/lib/store";
import { countOrderAttempts, recordOrderAttempt } from "@/lib/store";
import type { Order, OrderItem } from "@/lib/types";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Cloudflare Turnstile: the order form sends a token, Cloudflare says whether it is real. */
async function turnstileOk(token: string, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

const ORDERS_PER_HOUR = 10;

type IncomingItem = { id?: string; qty?: number };

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Bot check and per-address throttle, before anything is read or written.
    const ip = (
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for") ??
      "unknown"
    )
      .split(",")[0]
      .trim()
      .slice(0, 64);
    if (!(await turnstileOk(String(body?.turnstileToken ?? ""), ip))) {
      return NextResponse.json(
        { error: "We could not confirm you are a person. Please try again.", code: "captcha" },
        { status: 400 },
      );
    }
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    if ((await countOrderAttempts(ip, hourAgo)) >= ORDERS_PER_HOUR) {
      return NextResponse.json(
        {
          error: "Too many orders from this connection. Please try again in a little while.",
          code: "throttle",
        },
        { status: 429 },
      );
    }
    await recordOrderAttempt(ip).catch(() => undefined);

    const menu = await getMenu();

    const rawItems: IncomingItem[] = Array.isArray(body?.items) ? body.items : [];
    const items: OrderItem[] = [];

    for (const raw of rawItems) {
      const item = menu.find((m) => m.id === raw?.id);
      const qty = Math.max(1, Math.min(99, Number(raw?.qty) || 0));
      if (!item || !item.available) continue;
      items.push({ id: item.id, name: item.name, price: item.price, qty });
    }

    if (!items.length) {
      return NextResponse.json({ error: "Your basket is empty." }, { status: 400 });
    }

    const customerName = String(body?.customerName ?? "").trim();
    const rawPhone = String(body?.phone ?? "").trim();
    const phone = normalizeEgPhone(rawPhone);
    const fulfilment = body?.fulfilment === "pickup" ? "pickup" : "delivery";

    if (!customerName || !rawPhone) {
      return NextResponse.json({ error: "Name and phone are required." }, { status: 400 });
    }
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid phone number", code: "phone" },
        { status: 400 },
      );
    }
    if (fulfilment === "delivery" && !String(body?.address ?? "").trim()) {
      return NextResponse.json({ error: "Delivery address is required." }, { status: 400 });
    }

    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const areaName = String(body?.area ?? "").trim();
    const zone = site.delivery.zones.find(
      (z) => z.name.en === areaName || z.name.ar === areaName || z.id === areaName,
    );
    if (fulfilment === "delivery" && !zone) {
      return NextResponse.json({ error: "Please choose your delivery area." }, { status: 400 });
    }
    const deliveryFee = fulfilment === "pickup" ? 0 : (zone?.fee ?? 0);

    if (subtotal < site.delivery.minimumOrder) {
      return NextResponse.json(
        { error: `Minimum order is ${site.delivery.minimumOrder} ${site.currency}.` },
        { status: 400 },
      );
    }

    const order: Order = {
      id: crypto.randomUUID(),
      orderNumber: await nextOrderNumber(),
      createdAt: new Date().toISOString(),
      status: "new",
      customerName,
      phone,
      email: String(body?.email ?? "").trim() || undefined,
      fulfilment,
      address: String(body?.address ?? "").trim() || undefined,
      area: areaName || undefined,
      date: String(body?.date ?? "").trim() || undefined,
      slot: String(body?.slot ?? "").trim() || undefined,
      notes: String(body?.notes ?? "").trim() || undefined,
      items,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      locale: "en", // English only for now (was: body?.locale === "ar" ? "ar" : "en")
    };

    await createOrder(order);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    console.error("order failed", err);
    return NextResponse.json(
      { error: "We couldn't save your order. Please try again or call the bakery." },
      { status: 500 },
    );
  }
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const orders = await listOrders();
  return NextResponse.json({ orders, mode: usingSupabase ? "supabase" : "local" });
}
