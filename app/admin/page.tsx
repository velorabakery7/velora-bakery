"use client";

import { useCallback, useEffect, useState } from "react";
import type { MenuItem } from "@/lib/menu";
import { apiUrl, authHeaders, setToken } from "@/lib/api";
import { menu as staticMenu } from "@/lib/menu";
import { applyOverrides } from "@/lib/merge-menu";
import type { Order, OrderStatus } from "@/lib/types";
import { orderStatuses } from "@/lib/types";

const statusLabel: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  preparing: "In the oven",
  ready: "Ready",
  out_for_delivery: "Out for delivery",
  completed: "Completed",
  cancelled: "Cancelled",
};

function egp(n: number) {
  return `EGP ${new Intl.NumberFormat("en-EG").format(n)}`;
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [tab, setTab] = useState<"orders" | "menu">("orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [mode, setMode] = useState<"supabase" | "local">("local");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(apiUrl("/api/orders"), { cache: "no-store", headers: authHeaders() });
    if (res.status === 401) {
      setAuthed(false);
      setLoading(false);
      return;
    }
    const data = await res.json();
    setOrders(data.orders ?? []);
    setMode(data.mode ?? "local");
    setAuthed(true);
    const menuRes = await fetch(apiUrl("/api/menu"), { cache: "no-store" });
    if (menuRes.ok) {
      const menuData = await menuRes.json();
      setMenu(applyOverrides(staticMenu, menuData.menu));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    const res = await fetch(apiUrl("/api/admin/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      setLoginError(
        res.status === 429
          ? "Too many wrong passwords. Try again in 15 minutes."
          : "Wrong password. Try again.",
      );
      return;
    }
    const loginData = await res.json().catch(() => ({}));
    if (loginData?.token) setToken(String(loginData.token));
    setPassword("");
    await load();
  }

  async function signOut() {
    await fetch(apiUrl("/api/admin/logout"), { method: "POST", headers: authHeaders() });
    setToken(null);
    setAuthed(false);
    setOrders([]);
  }

  async function setStatus(orderNumber: string, status: OrderStatus) {
    setSaving(orderNumber);
    const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setOrders((prev) => prev.map((o) => (o.orderNumber === orderNumber ? { ...o, status } : o)));
    }
    setSaving(null);
  }

  async function saveItem(
    item: MenuItem,
    patch: { price?: number; available?: boolean; stock_qty?: number | null },
  ) {
    setSaving(item.id);
    const res = await fetch(apiUrl("/api/menu"), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ id: item.id, ...patch }),
    });
    if (res.ok) {
      setMenu((prev) => prev.map((m) => (m.id === item.id ? { ...m, ...patch } : m)));
      setSavedMsg(`Saved ${item.name.en}`);
      window.setTimeout(() => setSavedMsg(""), 2000);
    }
    setSaving(null);
  }

  if (authed === null) {
    return (
      <div className="admin admin--login">
        <p style={{ color: "#7b6a63" }}>Loading…</p>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="admin admin--login">
        <form className="admin-login" onSubmit={signIn}>
          <h1>Velora Admin</h1>
          <p style={{ fontSize: "0.85rem", color: "#7b6a63", margin: 0 }}>
            Orders and menu, in one place.
          </p>
          {loginError ? <div className="alert alert--error">{loginError}</div> : null}
          <div className="field">
            <label htmlFor="pw">Password</label>
            <input
              id="pw"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <button className="btn btn--block" type="submit">
            Sign in
          </button>
        </form>
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const todays = orders.filter((o) => o.createdAt.slice(0, 10) === today);
  const pending = orders.filter((o) => o.status === "new").length;
  const revenue = orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.total, 0);

  return (
    <div className="admin">
      <div className="admin-top">
        <h1>Velora Admin</h1>
        <div className="admin-top__actions">
          <button className="admin-btn" onClick={() => void load()}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button className="admin-btn admin-btn--solid" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>

      <div className="admin-body">
        <div className="banner">
          {mode === "supabase"
            ? "Connected to Supabase."
            : "Local mode: orders are stored in a file on this server, not in Supabase. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before taking real orders."}
        </div>

        <div className="admin-tabs" role="tablist">
          <button
            className="admin-tab"
            role="tab"
            aria-selected={tab === "orders"}
            onClick={() => setTab("orders")}
          >
            Orders ({orders.length})
          </button>
          <button
            className="admin-tab"
            role="tab"
            aria-selected={tab === "menu"}
            onClick={() => setTab("menu")}
          >
            Menu
          </button>
        </div>

        {tab === "orders" ? (
          <>
            <div className="stat-row">
              <div className="stat">
                <div className="stat__label">Today</div>
                <div className="stat__value">{todays.length}</div>
              </div>
              <div className="stat">
                <div className="stat__label">All orders</div>
                <div className="stat__value">{orders.length}</div>
              </div>
              <div className="stat">
                <div className="stat__label">New / unhandled</div>
                <div className="stat__value">{pending}</div>
              </div>
              <div className="stat">
                <div className="stat__label">Revenue</div>
                <div className="stat__value" style={{ fontSize: "1.2rem" }}>
                  {egp(revenue)}
                </div>
              </div>
            </div>

            {orders.length === 0 ? (
              <p style={{ color: "#7b6a63" }}>No orders yet. Orders placed on the site appear here.</p>
            ) : (
              <div className="orders">
                {orders.map((order) => (
                  <div className="order-card" key={order.orderNumber}>
                    <div className="order-card__head">
                      <div>
                        <span className="order-card__num">{order.orderNumber}</span>{" "}
                        <span className={`pill pill--${order.status}`}>
                          {statusLabel[order.status]}
                        </span>
                        {order.emailStatus && order.emailStatus.startsWith("failed") ? (
                          <>
                            {" "}
                            <span className="pill pill--cancelled" title={order.emailStatus}>
                              Email failed
                            </span>
                          </>
                        ) : null}
                      </div>
                      <span className="order-card__when">
                        {new Date(order.createdAt).toLocaleString("en-GB", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>

                    <div className="order-card__grid">
                      <div>
                        <span className="order-card__label">Customer</span>
                        {order.customerName}
                        <br />
                        <a href={`tel:${order.phone}`}>{order.phone}</a>
                        {order.email ? (
                          <>
                            <br />
                            <span style={{ color: "#7b6a63", fontSize: "0.8rem" }}>
                              {order.email}
                            </span>
                          </>
                        ) : null}
                      </div>
                      <div>
                        <span className="order-card__label">
                          {order.fulfilment === "pickup" ? "Pickup" : "Delivery"}
                        </span>
                        {order.fulfilment === "delivery" ? (
                          <>
                            {order.address}
                            {order.area ? `, ${order.area}` : ""}
                          </>
                        ) : (
                          "Collect from the bakery"
                        )}
                        {order.slot || order.date ? (
                          <>
                            <br />
                            <span style={{ color: "#7b6a63", fontSize: "0.8rem" }}>
                              {[order.date, order.slot].filter(Boolean).join(" · ")}
                            </span>
                          </>
                        ) : null}
                      </div>
                      <div>
                        <span className="order-card__label">Total</span>
                        {egp(order.total)}
                        <br />
                        <span style={{ color: "#7b6a63", fontSize: "0.8rem" }}>
                          items {egp(order.subtotal)} + delivery {egp(order.deliveryFee)}
                        </span>
                      </div>
                    </div>

                    <div className="order-items">
                      {order.items.map((i) => (
                        <div key={i.id}>
                          {i.qty} × {i.name.en} — {egp(i.price * i.qty)}
                        </div>
                      ))}
                      {order.notes ? (
                        <div style={{ marginTop: "0.4rem", color: "#4a1220" }}>Note: {order.notes}</div>
                      ) : null}
                    </div>

                    <div className="order-actions">
                      <select
                        className="select-sm"
                        value={order.status}
                        onChange={(e) =>
                          void setStatus(order.orderNumber, e.target.value as OrderStatus)
                        }
                        disabled={saving === order.orderNumber}
                      >
                        {orderStatuses.map((s) => (
                          <option key={s} value={s}>
                            {statusLabel[s]}
                          </option>
                        ))}
                      </select>
                      <a
                        className="admin-btn"
                        style={{ color: "#4a1220", borderColor: "#e0d6c9" }}
                        href={`tel:${order.phone}`}
                      >
                        Call
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {savedMsg ? <div className="banner">{savedMsg}</div> : null}
            <div className="menu-table">
              {menu.map((item) => (
                <div className="menu-row" key={item.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image} alt="" />
                  <div className="menu-row__names">
                    <span>{item.name.en}</span>
                    <small>{item.name.ar}</small>
                  </div>
                  <div className="menu-row__names">
                    <small>{item.category}</small>
                  </div>
                  <input
                    className="input-sm"
                    type="number"
                    min={0}
                    defaultValue={item.price}
                    title="Price (EGP)"
                    onBlur={(e) => {
                      const price = Number(e.target.value);
                      if (Number.isFinite(price) && price !== item.price) void saveItem(item, { price });
                    }}
                  />
                  <label
                    style={{ display: "flex", gap: "0.35rem", alignItems: "center", fontSize: "0.78rem" }}
                  >
                    <input
                      className="input-sm"
                      style={{ width: "5.2rem" }}
                      type="number"
                      min={0}
                      placeholder="∞"
                      title="Units in stock. Leave empty for unlimited."
                      defaultValue={typeof item.stock === "number" ? item.stock : ""}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const next = raw === "" ? null : Math.round(Number(raw));
                        if (next === null || Number.isFinite(next)) {
                          const current = typeof item.stock === "number" ? item.stock : null;
                          const safe = next === null ? null : Math.max(0, next);
                          if (safe !== current) void saveItem(item, { stock_qty: safe });
                        }
                      }}
                    />
                    <span style={{ color: "#7b6a63" }}>in stock</span>
                  </label>
                  <label
                    style={{
                      display: "flex",
                      gap: "0.35rem",
                      alignItems: "center",
                      fontSize: "0.78rem",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={item.available}
                      onChange={(e) => void saveItem(item, { available: e.target.checked })}
                    />
                    Available
                  </label>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
