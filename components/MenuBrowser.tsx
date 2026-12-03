"use client";

import { useMemo, useState } from "react";
import { t, formatPrice } from "@/lib/i18n";
import type { Category, MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { ProductCard } from "./ProductCard";
import { useCart } from "./CartProvider";
import { Basket } from "./icons";

export function MenuBrowser({
  locale,
  menu,
  categories,
  initialCategory,
}: {
  locale: Locale;
  menu: MenuItem[];
  categories: Category[];
  initialCategory?: string;
}) {
  const d = t(locale);
  const [active, setActive] = useState<string>(initialCategory ?? "all");
  const { count, setOpen } = useCart();

  const visible = useMemo(
    () => (active === "all" ? categories : categories.filter((c) => c.id === active)),
    [active, categories],
  );

  return (
    <>
      <div className="filters" role="group" aria-label={d.menu.title}>
        <button
          className="filter-btn"
          aria-pressed={active === "all"}
          onClick={() => setActive("all")}
        >
          {d.menu.all}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            className="filter-btn"
            aria-pressed={active === c.id}
            onClick={() => setActive(c.id)}
          >
            {c.name[locale]}
          </button>
        ))}
      </div>

      <div className="container">
        {visible.map((cat) => {
          const items = menu.filter((m) => m.category === cat.id).sort((a, b) => a.sort - b.sort);
          if (!items.length) return null;
          return (
            <section className="menu-section" key={cat.id} id={cat.id}>
              <div className="menu-section__head">
                <h2>{cat.name[locale]}</h2>
                <p>{cat.blurb[locale]}</p>
              </div>
              <div className="products">
                {items.map((item) => (
                  <ProductCard key={item.id} item={item} locale={locale} />
                ))}
              </div>
            </section>
          );
        })}
        <p className="menu-note">{d.menu.note}</p>
      </div>

      {count > 0 && (
        <button className="mobile-cart-bar" onClick={() => setOpen(true)}>
          <Basket size={18} />
          <span>
            {count} {count === 1 ? d.cart.item : d.cart.items} · {d.cart.checkout}
          </span>
        </button>
      )}
    </>
  );
}
