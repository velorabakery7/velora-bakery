"use client";

import { normalizeEgPhone } from "@/lib/phone";
import { loadTurnstile, renderTurnstile, resetTurnstile, turnstileToken } from "@/lib/turnstile";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { t, formatPrice } from "@/lib/i18n";
import type { MenuItem } from "@/lib/menu";
import type { Locale } from "@/lib/site";
import { site } from "@/lib/site";
import { useCart } from "./CartProvider";
import { apiUrl } from "@/lib/api";
import { useLiveMenu } from "@/lib/use-menu";
import { Chevron } from "./icons";

type Fulfilment = "delivery" | "pickup";

/** A random v4 uuid. crypto.randomUUID is missing on older iOS Safari. */
function newRequestId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function CheckoutForm({ locale, menu }: { locale: Locale; menu: MenuItem[] }) {
  const d = t(locale);
  const router = useRouter();
  const { resolve, subtotal, clear, ready } = useCart();
  const liveMenu = useLiveMenu(menu);

  const items = useMemo(() => resolve(liveMenu), [resolve, liveMenu]);
  const sub = useMemo(() => subtotal(liveMenu), [subtotal, liveMenu]);
  const itemCount = items.reduce((n, l) => n + l.qty, 0);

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
  const [phoneTouched, setPhoneTouched] = useState(false);
  // Order summary starts folded so the form is the first thing she sees.
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Ids of required fields left empty after pressing Place order.
  const [invalid, setInvalid] = useState<string[]>([]);
  // Turnstile renders into this box. In managed mode it stays out of the way
  // unless Cloudflare decides a visitor needs a check.
  const captchaBox = useRef<HTMLDivElement | null>(null);
  const captchaWidget = useRef<string | null>(null);
  // One id per basket. If the same order has to be sent twice, a double tap or
  // a retry after a failed check, both copies carry the same id, so the server
  // can tell a repeat from a second order. It changes when the basket changes.
  const requestId = useRef<{ sig: string; id: string } | null>(null);

  // The form only exists once the basket has loaded, so the widget is mounted
  // from the box's own ref rather than from a mount effect.
  const mountCaptcha = useCallback((el: HTMLDivElement | null) => {
    captchaBox.current = el;
    if (!el || captchaWidget.current) return;
    void loadTurnstile().then(() => {
      if (captchaWidget.current || !captchaBox.current) return;
      captchaWidget.current = renderTurnstile(captchaBox.current);
    });
  }, []);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const zone = site.delivery.zones.find((z) => z.id === form.area);
  const deliveryFee = fulfilment === "pickup" ? 0 : zone ? zone.fee : 0;
  const total = sub + deliveryFee;
  const belowMinimum = sub > 0 && sub < site.delivery.minimumOrder;
  const isInvalid = (id: string) => invalid.includes(id);
  // Live phone check: once she has left the field, a non-empty invalid number shows its error right away.
  const phoneShowsError = phoneTouched && form.phone.trim() !== "" && !normalizeEgPhone(form.phone);
  const fieldClass = (id: string, extra = "") =>
    ["field", extra, isInvalid(id) || (id === "phone" && phoneShowsError) ? "field--invalid" : ""].filter(Boolean).join(" ");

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
    const phone = normalizeEgPhone(form.phone);
    if (!phone) {
      setError(d.checkout.phoneInvalid);
      flagMissing(["phone"]);
      return;
    }

    const sig = JSON.stringify(items.map((l) => [l.item.id, l.qty]).sort());
    if (!requestId.current || requestId.current.sig !== sig) {
      requestId.current = { sig, id: newRequestId() };
    }

    setBusy(true);
    try {
      const captcha = await turnstileToken(captchaWidget.current);
      const res = await fetch(apiUrl("/api/orders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: requestId.current?.id,
          turnstileToken: captcha,
          customerName: form.name,
          phone,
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
        if (data?.code === "captcha" || data?.code === "throttle") {
          // The check has to be solved again before the next try.
          resetTurnstile(captchaWidget.current);
          setBusy(false);
          throw new Error(String(data.error));
        }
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
      router.push(`/${locale}/order?no=${encodeURIComponent(data.order.orderNumber)}&k=${encodeURIComponent(data.order.id)}`);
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
    <div className="checkout-page">
      <form className="checkout-inner" onSubmit={submit} noValidate>
        <section className={`checkout-summary ${summaryOpen ? "checkout-summary--open" : ""}`}>
          <button
            type="button"
            className="checkout-summary__toggle"
            aria-expanded={summaryOpen}
            aria-controls="order-summary"
            onClick={() => setSummaryOpen((v) => !v)}
          >
            <span className="checkout-summary__label">
              {d.checkout.summary}
              <span className="checkout-summary__meta">
                {itemCount === 1 ? d.checkout.itemsOne : d.checkout.itemsCount.replace("{n}", String(itemCount))}
              </span>
            </span>
            <span className="checkout-summary__amount">
              <span className="checkout-summary__total">{formatPrice(total, locale)}</span>
              <Chevron size={16} className="checkout-summary__chev" />
            </span>
          </button>

          {summaryOpen ? (
            <div className="checkout-summary__body" id="order-summary">
              {items.map(({ item, qty }) => (
                <div className="summary-line" key={item.id}>
                  <span>
                    {item.name[locale]} × {qty}
                  </span>
                  <span>{formatPrice(item.price * qty, locale)}</span>
                </div>
              ))}
              <div className="totals" style={{ marginTop: "0.8rem" }}>
                <div className="totals__row">
                  <span>{d.cart.subtotal}</span>
                  <span>{formatPrice(sub, locale)}</span>
                </div>
                <div className="totals__row">
                  <span>{d.cart.delivery}</span>
                  <span>
                    {deliveryFee === 0 ? d.cart.free : formatPrice(deliveryFee, locale)}
                  </span>
                </div>
                <div className="totals__row totals__row--total">
                  <span>{d.cart.total}</span>
                  <span>{formatPrice(total, locale)}</span>
                </div>
              </div>
            </div>
          ) : null}


        </section>

        <section className="form-card">
          {error ? <div className="alert alert--error">{error}</div> : null}

          <h2 className="checkout-section">{d.checkout.contact}</h2>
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
              {isInvalid("name") ? (
                <p className="field__error">{d.checkout.requiredField}</p>
              ) : null}
            </div>
            <div className={fieldClass("phone")}>
              <label htmlFor="phone">{d.checkout.phone}</label>
              <input
                id="phone"
                value={form.phone}
                onChange={(e) =>
                  update(
                    "phone",
                    e.target.value
                      .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
                      .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
                      .replace(/\D/g, "")
                      .slice(0, 14),
                  )
                }
                onBlur={() => setPhoneTouched(true)}
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="01x xxx xxxx"
                aria-invalid={isInvalid("phone") || phoneShowsError}
                required
              />
              {isInvalid("phone") || phoneShowsError ? (
                <p className="field__error">
                  {form.phone.trim() ? d.checkout.phoneInvalid : d.checkout.requiredField}
                </p>
              ) : null}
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

          <h2 className="checkout-section">{d.checkout.fulfilment}</h2>
          <div className="segmented">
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
            <div className="field-grid" style={{ marginTop: "1.1rem" }}>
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
            <p className="field__hint" style={{ marginTop: "1.1rem" }}>
              {d.checkout.pickupNote}
            </p>
          )}

          <div className="field-grid" style={{ marginTop: "1.1rem" }}>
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
        </section>

        <div className="checkout-submit">
          {belowMinimum ? (
            <div className="alert alert--error" role="alert">
              {d.cart.minMsg
                .replace("{min}", formatPrice(site.delivery.minimumOrder, locale))
                .replace("{more}", formatPrice(site.delivery.minimumOrder - sub, locale))}
            </div>
          ) : null}
          <div ref={mountCaptcha} className="turnstile-slot" />
          <button className="btn btn--block" type="submit" disabled={busy || belowMinimum}>
            {busy ? d.checkout.placing : d.checkout.place}
          </button>
          <p className="checkout-terms">{d.checkout.terms}</p>
        </div>
      </form>
    </div>
  );
}
