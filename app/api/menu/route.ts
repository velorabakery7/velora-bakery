import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { getMenu, updateMenuItem } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const menu = await getMenu();
  return NextResponse.json({ menu });
}

export async function PATCH(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const id = String(body?.id ?? "");
  if (!id) return NextResponse.json({ error: "Missing item id" }, { status: 400 });

  const patch: { price?: number; available?: boolean; name_en?: string; name_ar?: string } = {};
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: "Invalid price" }, { status: 400 });
    }
    patch.price = Math.round(price);
  }
  if (body.available !== undefined) patch.available = Boolean(body.available);
  if (typeof body.name_en === "string" && body.name_en.trim()) patch.name_en = body.name_en.trim();
  if (typeof body.name_ar === "string" && body.name_ar.trim()) patch.name_ar = body.name_ar.trim();

  try {
    await updateMenuItem(id, patch);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("menu update failed", err);
    return NextResponse.json({ error: "Could not update the item" }, { status: 500 });
  }
}
