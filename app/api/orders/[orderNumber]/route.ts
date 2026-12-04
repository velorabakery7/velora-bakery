import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { getOrderByNumber, updateOrderStatus } from "@/lib/store";
import { orderStatuses } from "@/lib/types";
import type { OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderNumber: string }> },
) {
  const { orderNumber } = await params;
  try {
    const order = await getOrderByNumber(decodeURIComponent(orderNumber));
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!order || !key || order.id !== key) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ order });
  } catch (err) {
    console.error("order lookup failed", err);
    return NextResponse.json({ error: "Could not load the order" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orderNumber: string }> },
) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { orderNumber } = await params;
  const body = await request.json().catch(() => null);
  const status = body?.status as OrderStatus;

  if (!status || !orderStatuses.includes(status)) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }

  try {
    await updateOrderStatus(decodeURIComponent(orderNumber), status);
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    console.error("status update failed", err);
    return NextResponse.json({ error: "Could not update the order" }, { status: 500 });
  }
}
