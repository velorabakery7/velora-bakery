"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { t, formatPrice } from "@/lib/i18n";
import { maxQty, type MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { site } from "@/lib/site";
import { useCart } from "./CartProvider";
import { useLiveMenu } from "@/lib/use-menu";
import { Close, Minus, Plus } from "./icons";

export function CartDrawer({ locale, menu }: { locale: Locale; menu: MenuItem[] }) {
  const d = t(locale);
  const liveMenu = useLiveMenu(menu);
  const { open, setOpen, resolve, subtotal, setQty, remove, lines } = useCart();
  const pathname = usePathname();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);

  if (!open) return null;

  const items = resolve(liveMenu);
  const sub = subtotal(liveMenu);
  const belowMinimum = sub > 0 && sub < site.delivery.minimumOrder;

  return (
    <>
      <div className="drawer-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={d.cart.title} ref={panelRef}>
        <div className="drawer__head">
          <h2>{d.cart.title}</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label={d.common.close}>
            <Close size={20} />
          </button>
        </div>

        <div className="drawer__body">
          {items.length === 0 ? (
            <div className="empty-state">
              <p>{d.cart.empty}</p>
              <Link href={`/${locale}/menu`} className="btn btn--outline" onClick={() => setOpen(false)}>
                {d.cart.emptyCta}
              </Link>
            </div>
          ) : (
            items.map(({ item, qty }) => (
              <div className="cart-line" key={item.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.image} alt={item.name[locale]} />
                <div>
                  <h3>{item.name[locale]}</h3>
                  <span className="cart-line__price">{formatPrice(item.price, locale)}</span>
                  <div className="qty">
                    <button onClick={() => setQty(item.id, qty - 1)} aria-label={`${d.cart.qty} -`}>
                      <Minus size={13} />
                    </button>
                    <span aria-live="polite">{qty}</span>
                    <button
                      onClick={() => setQty(item.id, qty + 1)}
                      disabled={qty >= maxQty(item)}
                      aria-label={`${d.cart.qty} +`}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
                <button className="cart-line__remove" onClick={() => remove(item.id)}>
                  {d.cart.remove}
                </button>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="drawer__foot">
            <div className="totals">
              <div className="totals__row">
                <span>{d.cart.subtotal}</span>
                <span>{formatPrice(sub, locale)}</span>
              </div>
              <div className="totals__row">
                <span>{d.cart.delivery}</span>
                <span>
                  {sub >= site.delivery.freeDeliveryFrom
                    ? d.cart.free
                    : (locale === "ar" ? "من " : "from ") +
                      formatPrice(Math.min(...site.delivery.zones.map((z) => z.fee)), locale)}
                </span>
              </div>
              <div className="totals__row totals__row--total">
                <span>{d.cart.total}</span>
                <span>
                  {formatPrice(sub, locale)}
                </span>
              </div>
            </div>
            {belowMinimum ? (
              <p style={{ fontSize: "0.78rem", color: "var(--wine)" }}>
                {d.cart.minimum}: {formatPrice(site.delivery.minimumOrder, locale)}
              </p>
            ) : null}
            <Link
              href={`/${locale}/checkout`}
              className="btn btn--block"
              onClick={() => setOpen(false)}
              aria-disabled={belowMinimum}
              style={belowMinimum ? { pointerEvents: "none", opacity: 0.5 } : undefined}
            >
              {d.cart.checkout}
            </Link>
            <p style={{ fontSize: "0.72rem", color: "var(--muted)", textAlign: "center" }}>
              {d.checkout.feeNote}
              {" · "}
              {d.checkout.freeDelivery.replace(
                "{amount}",
                formatPrice(site.delivery.freeDeliveryFrom, locale),
              )}
            </p>
          </div>
        )}
      </aside>
    </>
  );
}
