"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { t, formatDay, formatPrice } from "@/lib/i18n";
import type { Locale } from "@/lib/site";
import { site } from "@/lib/site";
import type { Order } from "@/lib/types";
import { apiUrl } from "@/lib/api";
import { Check } from "@/components/icons";

export function OrderLookup({ locale }: { locale: Locale }) {
  const d = t(locale);
  const params = useSearchParams();
  const number = params.get("no") ?? "";
  const key = params.get("k") ?? "";
  const [order, setOrder] = useState<Order | null>(null);
  const [state, setState] = useState<"loading" | "found" | "missing">("loading");

  useEffect(() => {
    if (!number) {
      setState("missing");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(number)}?key=${encodeURIComponent(key)}`), {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("not found");
        const data = await res.json();
        if (cancelled) return;
        setOrder(data.order ?? null);
        setState(data.order ? "found" : "missing");
      } catch {
        if (!cancelled) setState("missing");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [number, key]);

  if (state === "loading") {
    return (
      <div className="container confirm">
        <p className="lead">{d.common.loading}</p>
      </div>
    );
  }

  if (state === "missing" || !order) {
    return (
      <div className="container confirm">
        <h1>{d.confirm.notFound}</h1>
        <Link href={`/${locale}/menu`} className="btn" style={{ marginTop: "1.5rem" }}>
          {d.checkout.backToMenu}
        </Link>
      </div>
    );
  }

  return (
    <div className="container confirm">
      <div className="confirm__mark">
        <Check size={30} />
      </div>
      <h1>{d.confirm.title}</h1>
      <p className="lead" style={{ marginInline: "auto" }}>
        {d.confirm.body}
      </p>

      <div className="confirm__card">
        <div className="confirm__meta">
          <span>
            {d.confirm.number}: <strong>{order.orderNumber}</strong>
          </span>
          <span>
            {d.confirm.status}: <strong>{d.statuses[order.status]}</strong>
          </span>
        </div>

        <h2 style={{ fontSize: "1.15rem", marginBottom: "0.8rem" }}>{d.confirm.summary}</h2>
        {order.items.map((item) => (
          <div className="summary-line" key={item.id}>
            <span>
              {item.name[locale]} × {item.qty}
            </span>
            <span>{formatPrice(item.price * item.qty, locale)}</span>
          </div>
        ))}

        <div className="totals" style={{ marginTop: "1rem" }}>
          <div className="totals__row">
            <span>{d.cart.subtotal}</span>
            <span>{formatPrice(order.subtotal, locale)}</span>
          </div>
          <div className="totals__row">
            <span>{d.cart.delivery}</span>
            <span>{order.deliveryFee === 0 ? d.cart.free : formatPrice(order.deliveryFee, locale)}</span>
          </div>
          <div className="totals__row totals__row--total">
            <span>{d.cart.total}</span>
            <span>{formatPrice(order.total, locale)}</span>
          </div>
        </div>

        <div style={{ marginTop: "1.4rem", fontSize: "0.88rem", color: "var(--muted)" }}>
          {order.fulfilment === "delivery" ? (
            <p>
              {d.checkout.delivery}: {order.address}{order.area ? ` · ${site.delivery.zones.find((z) => z.id === order.area)?.name[locale] ?? order.area}` : ""}
            </p>
          ) : (
            <p>{d.checkout.pickupNote}</p>
          )}
          {order.date ? (
            <p>{d.checkout.date.replace(/\s*\(optional\)|\s*\(اختياري\)/g, "")}: {formatDay(order.date, locale)}</p>
          ) : null}
          {order.slot ? <p>{order.slot}</p> : null}
          {order.notes ? (
            <p>
              {d.checkout.notes}: {order.notes}
            </p>
          ) : null}
          <p style={{ marginTop: "0.6rem" }}>
            {site.address.line1[locale]} · {site.address.line2[locale]}
          </p>
        </div>
      </div>

      <Link href={`/${locale}/menu`} className="btn btn--outline" style={{ marginTop: "2rem" }}>
        {d.confirm.again}
      </Link>
    </div>
  );
}
