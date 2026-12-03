"use client";

import { useEffect, useRef, useState } from "react";
import { t, formatPrice } from "@/lib/i18n";
import { isSoldOut, maxQty, type MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { useCart } from "./CartProvider";
import { Minus, Plus } from "./icons";

export function ProductCard({ item, locale }: { item: MenuItem; locale: Locale }) {
  const d = t(locale);
  const { lines, add, setQty } = useCart();
  const qty = lines.find((l) => l.id === item.id)?.qty ?? 0;
  const [popped, setPopped] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const soldOut = isSoldOut(item);
  const cap = maxQty(item);
  const atCap = qty >= cap;
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  function bump() {
    setPopped(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPopped(false), 650);
  }

  function addOne() {
    if (soldOut) return;
    if (atCap) {
      setLimitHit(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setLimitHit(false), 2600);
      return;
    }
    add(item.id);
    bump();
  }

  return (
    <article className={`product ${soldOut ? "product--sold" : ""}`}>
      <div className="product__media">
        {item.badge === "bestseller" && <span className="product__badge">{d.menu.bestseller}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.name[locale]} loading="lazy" />
        {soldOut && <span className="product__soldout">{d.menu.soldOut}</span>}
      </div>
      <div className="product__body">
        <div>
          <h3 className="product__name">{item.name[locale]}</h3>
          <p className="product__desc">{item.description[locale]}</p>
        </div>
        <div style={{ display: "grid", gap: "0.5rem", justifyItems: "end" }}>
          <span className="product__price">{formatPrice(item.price, locale)}</span>
          {limitHit ? (
            <span className="product__stock">{d.menu.allTaken}</span>
          ) : typeof item.stock === "number" && item.stock > 0 && item.stock <= 10 ? (
            <span className="product__stock">
              {d.menu.onlyLeft.replace("{n}", String(item.stock))}
            </span>
          ) : null}
          {qty === 0 ? (
            <button
              type="button"
              className={`add-btn add-btn--icon ${popped ? "add-btn--pop" : ""}`}
              onClick={addOne}
              disabled={soldOut}
              aria-label={`${d.menu.add} ${item.name[locale]}`}
            >
              <Plus size={17} />
            </button>
          ) : (
            <div
              className={`add-stepper ${popped ? "add-stepper--pop" : ""}`}
              role="group"
              aria-label={item.name[locale]}
            >
              <button
                type="button"
                onClick={() => setQty(item.id, qty - 1)}
                aria-label={`${d.menu.oneLess} — ${item.name[locale]}`}
              >
                <Minus size={14} />
              </button>
              <span aria-live="polite">{qty}</span>
              <button
                type="button"
                onClick={addOne}
                aria-disabled={atCap}
                aria-label={`${d.menu.add} ${item.name[locale]}`}
              >
                <Plus size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
