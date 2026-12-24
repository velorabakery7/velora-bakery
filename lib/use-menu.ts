"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "./api";
import { applyOverrides } from "./merge-menu";
import type { Category, CategoryId, MenuItem } from "./menu";

type MenuPayload = {
  menu?: unknown;
  categories?: { id?: string; name_en?: string; name_ar?: string; description_en?: string; description_ar?: string }[];
};

// One request per page load, shared by every component that needs the live menu.
let pending: Promise<MenuPayload | null> | null = null;

function loadMenu(): Promise<MenuPayload | null> {
  if (!pending) {
    pending = fetch(apiUrl("/api/menu"), { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<MenuPayload>) : null))
      .catch(() => null);
    pending.then((data) => {
      if (!data) pending = null;
    });
  }
  return pending;
}

/**
 * Live menu: the static build plus the price, availability and stock values
 * stored in the database, plus any items added from the admin form. Static
 * export means there is no server render, so this is fetched once on mount.
 */
export function useLiveMenu(base: MenuItem[]): MenuItem[] {
  const [items, setItems] = useState<MenuItem[]>(base);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await loadMenu();
      if (cancelled || !data) return;
      if (Array.isArray(data.menu) && data.menu.length) {
        setItems(applyOverrides(base, data.menu));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);
  return items;
}

/**
 * Categories created from the admin form, shown after the built-in ones with
 * the same heading, description and grid treatment.
 */
export function useLiveCategories(base: Category[]): Category[] {
  const [categories, setCategories] = useState<Category[]>(base);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await loadMenu();
      if (cancelled || !data || !Array.isArray(data.categories) || !data.categories.length) return;
      const extra: Category[] = [];
      for (const row of data.categories) {
        if (!row || !row.id) continue;
        const en = row.name_en || row.id;
        const ar = row.name_ar || "";
        const blurbEn = row.description_en || "";
        const blurbAr = row.description_ar || "";
        extra.push({
          id: row.id as CategoryId,
          name: { en, ar },
          blurb: { en: blurbEn, ar: blurbAr },
          image: "",
        });
      }
      if (extra.length) setCategories([...base, ...extra]);
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);
  return categories;
}
