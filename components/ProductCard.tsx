"use client";

import { useState } from "react";
import { t, formatPrice } from "@/lib/i18n";
import type { MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { useCart } from "./CartProvider";
import { Plus } from "./icons";

export function ProductCard({ item, locale }: { item: MenuItem; locale: Locale }) {
  const d = t(locale);
  const { add, setOpen } = useCart();
  const [added, setAdded] = useState(false);

  function handleAdd() {
    if (!item.available) return;
    add(item.id);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1400);
  }

  return (
    <article className={`product ${item.available ? "" : "product--sold"}`}>
      <div className="product__media">
        {item.badge === "bestseller" && <span className="product__badge">{d.menu.bestseller}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.name[locale]} loading="lazy" />
        {!item.available && <span className="product__soldout">{d.menu.soldOut}</span>}
      </div>
      <div className="product__body">
        <div>
          <h3 className="product__name">{item.name[locale]}</h3>
          <p className="product__desc">{item.description[locale]}</p>
        </div>
        <div style={{ display: "grid", gap: "0.5rem", justifyItems: "end" }}>
          <span className="product__price">{formatPrice(item.price, locale)}</span>
          <button
            className={`add-btn ${added ? "add-btn--added" : ""}`}
            onClick={handleAdd}
            disabled={!item.available}
            aria-label={`${d.menu.add} ${item.name[locale]}`}
            onDoubleClick={() => setOpen(true)}
          >
            {added ? "✓" : <Plus size={14} />}
            <span>{added ? d.menu.added : d.menu.add}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
