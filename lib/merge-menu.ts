import type { MenuItem } from "./menu";

export type MenuRow = {
  id: string;
  price?: number | null;
  available?: boolean | null;
  name_en?: string | null;
  name_ar?: string | null;
  category?: string;
  stock_qty?: number | null;
};

/**
 * Applies price / availability / name overrides from the database on top of the
 * static menu. A full item (one that already has a category) replaces the base
 * item outright, so the same helper works with the server route and with the
 * edge function.
 */
export function applyOverrides(base: MenuItem[], rows: unknown): MenuItem[] {
  if (!Array.isArray(rows) || rows.length === 0) return base;
  const byId = new Map<string, MenuRow>();
  for (const row of rows as MenuRow[]) {
    if (row && typeof row.id === "string") byId.set(row.id, row);
  }
  return base.map((item) => {
    const row = byId.get(item.id);
    if (!row) return item;
    if (row.category) return row as unknown as MenuItem;
    return {
      ...item,
      price: typeof row.price === "number" ? row.price : item.price,
      available: typeof row.available === "boolean" ? row.available : item.available,
      stock: typeof row.stock_qty === "number" ? row.stock_qty : null,
      name: {
        en: row.name_en || item.name.en,
        ar: row.name_ar || item.name.ar,
      },
    };
  });
}
