import type { CategoryId, MenuItem } from "./menu";

export type MenuRow = {
  id: string;
  price?: number | null;
  available?: boolean | null;
  name_en?: string | null;
  name_ar?: string | null;
  category?: string | null;
  stock_qty?: number | null;
  description_en?: string | null;
  description_ar?: string | null;
  image_url?: string | null;
  badge?: string | null;
  sort?: number | null;
  custom?: boolean;
};

function rowToItem(row: MenuRow): MenuItem | null {
  if (!row.category) return null;
  const en = row.name_en || row.id;
  const ar = row.name_ar || "";
  const descriptionEn = row.description_en || "";
  const descriptionAr = row.description_ar || "";
  return {
    id: row.id,
    category: row.category as CategoryId,
    name: { en, ar },
    description: { en: descriptionEn, ar: descriptionAr },
    price: typeof row.price === "number" ? row.price : 0,
    image: row.image_url || "",
    badge: row.badge === "new" || row.badge === "bestseller" ? row.badge : undefined,
    available: row.available !== false,
    stock: typeof row.stock_qty === "number" ? row.stock_qty : null,
    sort: typeof row.sort === "number" ? row.sort : 500,
  };
}

/**
 * Applies price / availability / name overrides from the database on top of the
 * static menu, then appends the items that were added from the admin form (they
 * carry a category and live in a file in Storage, so they are not in the static
 * menu at all). The same helper works with the server route and with the edge
 * function.
 */
export function applyOverrides(base: MenuItem[], rows: unknown): MenuItem[] {
  if (!Array.isArray(rows) || rows.length === 0) return base;
  const byId = new Map<string, MenuRow>();
  for (const row of rows as MenuRow[]) {
    if (row && typeof row.id === "string") byId.set(row.id, row);
  }
  const baseIds = new Set(base.map((item) => item.id));
  const merged = base.map((item) => {
    const row = byId.get(item.id);
    if (!row) return item;
    if (row.category) return row as unknown as MenuItem;
    return {
      ...item,
      price: typeof row.price === "number" ? row.price : item.price,
      available: typeof row.available === "boolean" ? row.available : item.available,
      stock: typeof row.stock_qty === "number" ? row.stock_qty : null,
      image: row.image_url || item.image,
      name: {
        en: row.name_en || item.name.en,
        ar: row.name_ar || item.name.ar,
      },
    };
  });
  const added: MenuItem[] = [];
  for (const row of byId.values()) {
    if (baseIds.has(row.id)) continue;
    const item = rowToItem(row);
    if (item) added.push(item);
  }
  if (!added.length) return merged;
  return [...merged, ...added];
}
