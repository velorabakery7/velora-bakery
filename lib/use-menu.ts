"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "./api";
import { applyOverrides } from "./merge-menu";
import type { MenuItem } from "./menu";

/**
 * Live menu: the static build plus the price, availability and stock values
 * stored in the database. Static export means there is no server render, so the
 * database values are fetched once on mount.
 */
export function useLiveMenu(base: MenuItem[]): MenuItem[] {
  const [items, setItems] = useState<MenuItem[]>(base);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl("/api/menu"), { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.menu) && data.menu.length) {
          setItems(applyOverrides(base, data.menu));
        }
      } catch {
        /* keep the static menu */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);
  return items;
}
