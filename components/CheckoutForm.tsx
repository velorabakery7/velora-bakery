"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { t, formatPrice } from "@/lib/i18n";
import type { MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { site } from "@/lib/site";
import { useCart } from "./CartProvider";
import { apiUrl } from "@/lib/api";
import { useLiveMenu } from "@/lib/use-menu";

type Fulfilment = "delivery" | "pickup";

export function CheckoutForm({ locale, menu }: { locale: Locale; menu: MenuItem[] }) {
  const d = t(locale);
  const router = useRouter();
  const { resolve, subtotal, clear, ready } = useCart();
  const liveMenu = useLiveMenu(menu);

  const items = useMemo(() => resolve(liveMenu), [resolve, liveMenu]);
  const sub = useMemo(() => subtotal(liveMenu), [subtotal, liveMenu]);

  const [fulfilment, setFulfilment] = useState<Fulfilment>("delivery");
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    area: "",
    date: "",
    notes: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Ids of required fields left empty after pressing Place order.
  const [invalid, setInvalid] = useState<string[]>([]);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const zone = site.delivery.zones.find((z) => z.id === form.area);
  const deliveryFee = fulfilment === "pickup" ? 0 : zone ? zone.fee : 0;
  const total = sub + deliveryFee;
  const belowMinimum = sub > 0 && sub < site.delivery.minimumOrder;
  const isInvalid = (id: string) => invalid.includes(id);
  const fieldClass = (id: string, extra = "") =>
    ["field", extra, isInvalid(id) ? "field--invalid" : ""].filter(Boolean).join(" ");

  function update(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setInvalid((list) => (list.includes(key) ? list.filter((k) => k !== key) : list));
  }

  /** Scroll to the first empty required field and focus it. */
  function flagMissing(ids: string[]) {
    setInvalid(ids);
    const el = document.getElementById(ids[0]);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!items.length) {
      setError(d.checkout.emptyBasket);
      return;
    }
    const missing: string[] = [];
    if (!form.name.trim()) missing.push("name");
    if (!form.phone.trim()) missing.push("phone");
    if (fulfilment === "delivery") {
      if (!form.address.trim()) missing.push("address");
      if (!form.area) missing.push("area");
    }
    if (missing.length) {
      setError(d.checkout.required);
      flagMissing(missing);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/orders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: form.name,
          phone: form.phone,
          email: form.email,
          fulfilment,
          address: fulfilment === "delivery" ? form.address : "",
          area: fulfilment === "delivery" ? form.area : "",
          date: form.date,
          slot: "",
          notes: form.notes,
          locale,
          items: items.map((l) => ({ id: l.item.id, qty: l.qty })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === "stock") {
          const name =
            liveMenu.find((m) => m.id === data.itemId)?.name[locale] ?? data.itemName ?? "";
          throw new Error(
            d.checkout.stockLimit
              .replace("{name}", String(name))
              .replace("{n}", String(data.available ?? 0)),
          );
        }
        throw new Error(data?.error || "Order failed");
      }
      clear();
      router.push(`/${locale}/order?no=${encodeURIComponent(data.order.orderNumber)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <div className="container" style={{ paddingBlock: "4rem", color: "var(--muted)" }}>
        {d.common.loading}
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="container" style={{ paddingBlock: "4rem" }}>
        <div className="empty-state">
          <p>{d.checkout.emptyBasket}</p>
          <Link href={`/${locale}/menu`} className="btn">
            {d.checkout.backToMenu}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form className="container checkout-grid" onSubmit={submit} noValidate>
      <div className="form-card">
        {error ? <div className="alert alert--error">{error}</div> : null}

        <h2 style={{ fontSize: "1.3rem", marginBottom: "1.2rem" }}>{d.checkout.contact}</h2>
        <div className="field-grid">
          <div className={fieldClass("name")}>
            <label htmlFor="name">{d.checkout.name}</label>
            <input
              id="name"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              autoComplete="name"
              aria-invalid={isInvalid("name")}
              required
            />
            {isInvalid("name") ? <p className="field__error">{d.checkout.requiredField}</p> : null}
          </div>
          <div className={fieldClass("phone")}>
            <label htmlFor="phone">{d.checkout.phone}</label>
            <input
              id="phone"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="01x xxx xxxx"
              aria-invalid={isInvalid("phone")}
              required
            />
            {isInvalid("phone") ? <p className="field__error">{d.checkout.requiredField}</p> : null}
          </div>
          <div className="field field--full">
            <label htmlFor="email">{d.checkout.email}</label>
            <input
              id="email"
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              autoComplete="email"
              dir="ltr"
            />
          </div>
        </div>

        <h2 style={{ fontSize: "1.3rem", margin: "2rem 0 1.2rem" }}>{d.checkout.fulfilment}</h2>
        <div className="segmented" style={{ marginBottom: "1.4rem" }}>
          <label>
            <input
              type="radio"
              name="fulfilment"
              value="delivery"
              checked={fulfilment === "delivery"}
              onChange={() => setFulfilment("delivery")}
            />
            {d.checkout.delivery}
          </label>
          <label>
            <input
              type="radio"
              name="fulfilment"
              value="pickup"
              checked={fulfilment === "pickup"}
              onChange={() => setFulfilment("pickup")}
            />
            {d.checkout.pickup}
          </label>
        </div>

        {fulfilment === "delivery" ? (
          <div className="field-grid">
            <div className={fieldClass("address", "field--full")}>
              <label htmlFor="address">{d.checkout.address}</label>
              <input
                id="address"
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
                autoComplete="street-address"
                aria-invalid={isInvalid("address")}
                required
              />
              {isInvalid("address") ? (
                <p className="field__error">{d.checkout.requiredField}</p>
              ) : null}
            </div>
            <div className={fieldClass("area", "field--full")}>
              <label htmlFor="area">{d.checkout.area}</label>
              <select
                id="area"
                value={form.area}
                onChange={(e) => update("area", e.target.value)}
                aria-invalid={isInvalid("area")}
              >
                <option value="">{d.checkout.areaPlaceholder}</option>
                {site.delivery.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name[locale]}
                  </option>
                ))}
              </select>
              {isInvalid("area") ? (
                <p className="field__error">{d.checkout.areaRequired}</p>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="field__hint" style={{ marginBottom: "1rem" }}>
            {d.checkout.pickupNote}
          </p>
        )}

        <div className="field-grid" style={{ marginTop: "1.2rem" }}>
          <div className="field field--full">
            <label htmlFor="date">{d.checkout.date}</label>
            <input
              id="date"
              type="date"
              min={today}
              value={form.date}
              onChange={(e) => update("date", e.target.value)}
            />
            <p className="field__hint">{d.checkout.dateHint}</p>
          </div>
          <div className="field field--full">
            <label htmlFor="notes">{d.checkout.notes}</label>
            <textarea
              id="notes"
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
              placeholder={d.checkout.notesPlaceholder}
            />
          </div>
        </div>
      </div>

      <aside className="summary-card">
        <h2>{d.checkout.summary}</h2>
        {items.map(({ item, qty }) => (
          <div className="summary-line" key={item.id}>
            <span>
              {item.name[locale]} × {qty}
            </span>
            <span>{formatPrice(item.price * qty, locale)}</span>
          </div>
        ))}

        <div className="totals" style={{ marginTop: "1rem" }}>
          <div className="totals__row">
            <span>{d.cart.subtotal}</span>
            <span>{formatPrice(sub, locale)}</span>
          </div>
          <div className="totals__row">
            <span>{d.cart.delivery}</span>
            <span>{deliveryFee === 0 ? d.cart.free : formatPrice(deliveryFee, locale)}</span>
          </div>
          <div className="totals__row totals__row--total">
            <span>{d.cart.total}</span>
            <span>{formatPrice(total, locale)}</span>
          </div>
        </div>

        {belowMinimum ? (
          <p style={{ fontSize: "0.8rem", color: "var(--wine)", marginTop: "0.8rem" }}>
            {d.checkout.minError}: {formatPrice(site.delivery.minimumOrder, locale)}
          </p>
        ) : null}

        <button
          className="btn btn--block"
          type="submit"
          disabled={busy || belowMinimum}
          style={{ marginTop: "1.2rem" }}
        >
          {busy ? d.checkout.placing : d.checkout.place}
        </button>
        <p style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: "0.8rem" }}>
          {d.checkout.terms}
        </p>
      </aside>
    </form>
  );
}
