"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { photoProps } from "@/lib/photo";
import type { MenuItem } from "@/lib/menu";
import { apiUrl } from "@/lib/api";
import { categories as menuCategories, menu as staticMenu } from "@/lib/menu";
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

function when(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

const ACTIVITY_LABELS: Record<string, string> = {
  login_ok: "Signed in",
  login_failed: "Failed sign-in",
  item_changed: "Item changed",
  item_added: "Item added",
  item_removed: "Item removed",
  photo_uploaded: "Photo uploaded",
  category_added: "Category added",
  category_removed: "Category removed",
  order_status: "Order status",
  "2fa_enabled": "Two-factor turned on",
  "2fa_disabled": "Two-factor turned off",
  "2fa_setup_started": "Two-factor setup started",
};

function egp(n: number) {
  return `EGP ${new Intl.NumberFormat("en-EG").format(n)}`;
}

/**
 * Shrinks a photo in the browser before it is uploaded: a phone photo is often
 * 3-5 MB, which is slow to upload and slow for customers to download. Longest
 * side 1400 px, JPEG at 0.86. Falls back to the original file if anything fails.
 */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, 1400 / longest);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [tab, setTab] = useState<"orders" | "menu" | "activity">("orders");
  const [twofa, setTwofa] = useState<{ enabled: boolean; enrolledAt: string | null } | null>(null);
  const [setup, setSetup] = useState<{ secret: string; setupKey: string; otpauth: string } | null>(null);
  const [setupCode, setSetupCode] = useState("");
  const [secMsg, setSecMsg] = useState("");
  const [secErr, setSecErr] = useState("");
  const [secBusy, setSecBusy] = useState(false);
  const [activity, setActivity] = useState<{ at: string; kind: string; detail: string; ip?: string }[]>([]);
  const [activitySource, setActivitySource] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [mode, setMode] = useState<"supabase" | "local">("local");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState("");
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [menuFilter, setMenuFilter] = useState("__all");
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [customCategories, setCustomCategories] = useState<
    { id: string; name_en: string; name_ar: string; description_en: string }[]
  >([]);
  const [categoryValue, setCategoryValue] = useState("cakes");
  const [catModal, setCatModal] = useState(false);
  const [catName, setCatName] = useState("");
  const [catNameAr, setCatNameAr] = useState("");
  const [catLine, setCatLine] = useState("");
  const [catError, setCatError] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [photoName, setPhotoName] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(apiUrl("/api/orders"), { cache: "no-store", credentials: "same-origin" });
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
      const rows: { id?: string; custom?: boolean }[] = Array.isArray(menuData.menu) ? menuData.menu : [];
      setCustomIds(rows.filter((row) => row.custom && row.id).map((row) => String(row.id)));
      const cats: { id?: string; name_en?: string; name_ar?: string; description_en?: string }[] = Array.isArray(
        menuData.categories,
      )
        ? menuData.categories
        : [];
      setCustomCategories(
        cats
          .filter((cat) => cat && cat.id && cat.name_en)
          .map((cat) => ({
            id: String(cat.id),
            name_en: String(cat.name_en),
            name_ar: String(cat.name_ar ?? ""),
            description_en: String(cat.description_en ?? ""),
          })),
      );
    }
    const secRes = await fetch(apiUrl("/api/admin/2fa"), { cache: "no-store", credentials: "same-origin" });
    if (secRes.ok) {
      const sec = (await secRes.json()) as { enabled?: boolean; enrolledAt?: string | null };
      setTwofa({ enabled: Boolean(sec.enabled), enrolledAt: sec.enrolledAt ?? null });
    }
    const logRes = await fetch(apiUrl("/api/admin/activity"), { cache: "no-store", credentials: "same-origin" });
    if (logRes.ok) {
      const log = (await logRes.json()) as {
        entries?: { at: string; kind: string; detail: string; ip?: string }[];
        source?: string;
      };
      setActivity(Array.isArray(log.entries) ? log.entries : []);
      setActivitySource(log.source ?? "");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* ---- new-order alert: banner, sound, tab title ---- */
  const [newOrders, setNewOrders] = useState<Order[]>([]);
  const [soundOn, setSoundOn] = useState(true);
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(true);

  useEffect(() => {
    const saved = window.localStorage.getItem("velora-admin-sound");
    if (saved === "off") {
      setSoundOn(false);
      soundRef.current = false;
    }
    // Browsers only allow sound after a tap on the page, so unlock on the first one.
    const unlock = () => {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audio.current) audio.current = new Ctx();
        void audio.current.resume();
      } catch {
        /* no audio support */
      }
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  function ding() {
    const ctx = audio.current;
    if (!ctx || !soundRef.current) return;
    const tones = [880, 1175, 880, 1175, 880, 1175];
    tones.forEach((hz, i) => {
      const t = ctx.currentTime + i * 0.28;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    soundRef.current = next;
    window.localStorage.setItem("velora-admin-sound", next ? "on" : "off");
    if (next) window.setTimeout(ding, 50);
  }

  // Remember what is already on the list, then every 30 seconds look for orders we have not seen.
  useEffect(() => {
    if (!authed) {
      seen.current = null;
      return;
    }
    if (!seen.current) seen.current = new Set(orders.map((o) => o.orderNumber));
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(apiUrl("/api/orders"), { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) return;
        const data = await res.json();
        const list: Order[] = data.orders ?? [];
        const known = seen.current ?? new Set<string>();
        const fresh = list.filter((o) => !known.has(o.orderNumber));
        if (fresh.length) {
          fresh.forEach((o) => known.add(o.orderNumber));
          seen.current = known;
          setNewOrders((prev) => [...fresh, ...prev]);
          ding();
        }
        setOrders(list);
      } catch {
        /* try again next time */
      }
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  // Orders loaded by Refresh or a status change count as seen, so they do not ring later.
  useEffect(() => {
    if (!authed || !seen.current) return;
    orders.forEach((o) => seen.current?.add(o.orderNumber));
  }, [orders, authed]);

  useEffect(() => {
    const n = orders.filter((o) => o.status === "new").length;
    document.title = authed && n > 0 ? `(${n}) New orders · Velora Admin` : "Velora Admin";
  }, [orders, authed]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    const res = await fetch(apiUrl("/api/admin/login"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, code: loginCode }),
    });
    if (!res.ok) {
      const out = (await res.json().catch(() => ({}))) as { code?: string };
      if (out.code === "totp_required") {
        setNeedsCode(true);
        return;
      }
      if (out.code === "totp_invalid") {
        setNeedsCode(true);
        setLoginCode("");
        setLoginError("That code is not right. Wait for the next one and try again.");
        return;
      }
      setLoginError(
        res.status === 429
          ? "Too many wrong passwords. Try again in 15 minutes."
          : res.status === 503
            ? "Sign-in is unavailable right now. Please try again later."
            : "Wrong password. Try again.",
      );
      return;
    }
    // The server sets an HttpOnly cookie; the page never sees the session value.
    setPassword("");
    setLoginCode("");
    setNeedsCode(false);
    await load();
  }

  async function signOut() {
    await fetch(apiUrl("/api/admin/logout"), { method: "POST", credentials: "same-origin" });
    setAuthed(false);
    setOrders([]);
    setSetup(null);
    setTwofa(null);
    setActivity([]);
  }

  async function refreshActivity() {
    const res = await fetch(apiUrl("/api/admin/activity"), { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return;
    const log = (await res.json()) as {
      entries?: { at: string; kind: string; detail: string; ip?: string }[];
      source?: string;
    };
    setActivity(Array.isArray(log.entries) ? log.entries : []);
    setActivitySource(log.source ?? "");
  }

  async function startTwoFactor() {
    setSecErr("");
    setSecMsg("");
    setSecBusy(true);
    const res = await fetch(apiUrl("/api/admin/2fa/start"), { method: "POST", credentials: "same-origin" });
    const out = (await res.json().catch(() => ({}))) as {
      secret?: string;
      setupKey?: string;
      otpauth?: string;
      error?: string;
    };
    setSecBusy(false);
    if (!res.ok || !out.setupKey || !out.otpauth || !out.secret) {
      setSecErr(out.error ?? "Could not start the setup. Try again.");
      return;
    }
    setSetup({ secret: out.secret, setupKey: out.setupKey, otpauth: out.otpauth });
    setSetupCode("");
  }

  async function confirmTwoFactor() {
    setSecErr("");
    setSecMsg("");
    setSecBusy(true);
    const res = await fetch(apiUrl("/api/admin/2fa/confirm"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: setupCode }),
    });
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    setSecBusy(false);
    if (!res.ok) {
      setSecErr(out.error ?? "That code did not work. Try the current one.");
      return;
    }
    setSetup(null);
    setSetupCode("");
    setTwofa({ enabled: true, enrolledAt: new Date().toISOString() });
    setSecMsg("Two-factor is on. Next time you sign in you will also enter a code from your app.");
    void refreshActivity();
  }

  async function disableTwoFactor() {
    setSecErr("");
    setSecMsg("");
    setSecBusy(true);
    const res = await fetch(apiUrl("/api/admin/2fa/disable"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: setupCode }),
    });
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    setSecBusy(false);
    if (!res.ok) {
      setSecErr(out.error ?? "Enter the current code to turn it off.");
      return;
    }
    setSetupCode("");
    setTwofa({ enabled: false, enrolledAt: null });
    setSecMsg("Two-factor is off. The password alone signs you in again.");
    void refreshActivity();
  }

  async function copySetupKey() {
    if (!setup) return;
    try {
      await navigator.clipboard.writeText(setup.secret);
      setSecMsg("Key copied. Paste it into your authenticator app.");
    } catch {
      setSecMsg("Press and hold the key above to copy it.");
    }
  }

  async function setStatus(orderNumber: string, status: OrderStatus) {
    setSaving(orderNumber);
    const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderNumber)}`), {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setOrders((prev) => prev.map((o) => (o.orderNumber === orderNumber ? { ...o, status } : o)));
    }
    setSaving(null);
  }

  async function saveItem(
    item: MenuItem,
    patch: { price?: number; available?: boolean; stock_qty?: number | null; name_en?: string; name_ar?: string },
  ) {
    setSaving(item.id);
    const res = await fetch(apiUrl("/api/menu"), {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, ...patch }),
    });
    if (res.ok) {
      setMenu((prev) =>
        prev.map((m) => {
          if (m.id !== item.id) return m;
          const next = { ...m, ...patch };
          if (patch.name_en !== undefined || patch.name_ar !== undefined) {
            next.name = {
              en: patch.name_en !== undefined ? patch.name_en : m.name.en,
              ar: patch.name_ar !== undefined ? patch.name_ar : m.name.ar,
            };
          }
          return next;
        }),
      );
      setSavedMsg(`Saved ${patch.name_en ?? item.name.en}`);
      window.setTimeout(() => setSavedMsg(""), 2000);
    } else {
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      setSavedMsg(out.error || "Could not save that change.");
      window.setTimeout(() => setSavedMsg(""), 3000);
    }
    setSaving(null);
  }

  /**
   * Add an item with its own photo. The photo is shrunk in the browser, then the
   * form goes to /api/menu, which stores the photo and the item and returns.
   */
  async function addItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("photo");
    if (!(file instanceof File) || !file.size) {
      setAddError("Add a photo of the item.");
      return;
    }
    setAdding(true);
    setAddError("");
    try {
      const ready = await shrinkPhoto(file);
      data.set("photo", ready, ready.name);
      const res = await fetch(apiUrl("/api/menu"), {
        method: "POST",
        credentials: "same-origin",
        body: data,
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string; item?: { name_en?: string } };
      if (!res.ok) {
        setAddError(out.error || "Could not add the item. Please try again.");
        return;
      }
      form.reset();
      setPhotoName("");
      setAddOpen(false);
      setCategoryValue("cakes");
      setSavedMsg(`Added ${out.item?.name_en ?? "the item"}`);
      window.setTimeout(() => setSavedMsg(""), 2500);
      await load();
    } catch {
      setAddError("Could not add the item. Check the connection and try again.");
    } finally {
      setAdding(false);
    }
  }

  async function removeItem(id: string, name: string) {
    if (!window.confirm(`Remove ${name} from the menu? Its photo is deleted too.`)) return;
    setSaving(id);
    const res = await fetch(apiUrl(`/api/menu?id=${encodeURIComponent(id)}`), {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      setSavedMsg(`Removed ${name}`);
      window.setTimeout(() => setSavedMsg(""), 2000);
      await load();
    } else {
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      setSavedMsg(out.error || "Could not remove the item.");
      window.setTimeout(() => setSavedMsg(""), 3000);
    }
    setSaving(null);
  }

  function closeCatModal() {
    setCatModal(false);
    setCatError("");
    setCatName("");
    setCatNameAr("");
    setCatLine("");
  }

  // Escape closes the category dialog and leaves the item form exactly as it was.
  useEffect(() => {
    if (!catModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCatModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [catModal]);

  async function createCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = catName.trim();
    if (!name) {
      setCatError("Give the category a name.");
      return;
    }
    setCatSaving(true);
    setCatError("");
    try {
      const res = await fetch(apiUrl("/api/menu/category"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name_en: name, name_ar: catNameAr.trim(), description_en: catLine.trim() }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        error?: string;
        category?: { id: string; name_en: string; name_ar: string; description_en: string };
      };
      if (!res.ok || !out.category) {
        setCatError(out.error || "Could not create the category.");
        return;
      }
      const created = out.category;
      setCustomCategories((prev) => [...prev, created]);
      setCategoryValue(created.id);
      closeCatModal();
      setSavedMsg(`Category “${created.name_en}” created and selected`);
      window.setTimeout(() => setSavedMsg(""), 2500);
    } catch {
      setCatError("Could not create the category. Check the connection and try again.");
    } finally {
      setCatSaving(false);
    }
  }

  async function onPhotoChosen(event: React.ChangeEvent<HTMLInputElement>, item: MenuItem) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoBusy(item.id);
    try {
      const ready = await shrinkPhoto(file);
      const data = new FormData();
      data.append("photo", ready, ready.name);
      const up = await fetch(apiUrl("/api/menu/photo"), {
        method: "POST",
        credentials: "same-origin",
        body: data,
      });
      const upOut = (await up.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!up.ok || !upOut.url) {
        setSavedMsg(upOut.error || "Could not upload that photo.");
        window.setTimeout(() => setSavedMsg(""), 3000);
        return;
      }
      const res = await fetch(apiUrl("/api/menu"), {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, image_url: upOut.url }),
      });
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSavedMsg(out.error || "Could not change the photo.");
        window.setTimeout(() => setSavedMsg(""), 3000);
        return;
      }
      setSavedMsg(`Photo updated for ${item.name.en}`);
      window.setTimeout(() => setSavedMsg(""), 2500);
      await load();
    } catch {
      setSavedMsg("Could not change the photo. Check the connection and try again.");
      window.setTimeout(() => setSavedMsg(""), 3000);
    } finally {
      setPhotoBusy(null);
    }
  }

  async function removeCategory(id: string, name: string) {
    if (!window.confirm(`Delete the category "${name}"?`)) return;
    setSaving(`cat:${id}`);
    const res = await fetch(apiUrl(`/api/menu/category?id=${encodeURIComponent(id)}`), {
      method: "DELETE",
      credentials: "same-origin",
    });
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    setSavedMsg(res.ok ? `Deleted ${name}` : out.error || "Could not delete the category.");
    window.setTimeout(() => setSavedMsg(""), 3500);
    if (res.ok) await load();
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
          {needsCode ? (
            <div className="field">
              <label htmlFor="otp">Code from your authenticator app</label>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                autoFocus
                required
              />
            </div>
          ) : null}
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
          <button className="admin-btn" onClick={toggleSound} aria-pressed={soundOn}>
            {soundOn ? "Sound on" : "Sound off"}
          </button>
          <button className="admin-btn" onClick={() => void load()}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button className="admin-btn admin-btn--solid" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>

      <div className="admin-body">
        {newOrders.length ? (
          <div className="new-order-banner" role="alert">
            <div>
              <strong>
                {newOrders.length === 1 ? "New order" : `${newOrders.length} new orders`}
              </strong>
              {": "}
              {newOrders
                .slice(0, 3)
                .map((o) => `${o.orderNumber} · ${o.customerName} · ${egp(o.total)}`)
                .join("  |  ")}
            </div>
            <button
              className="admin-btn"
              onClick={() => {
                setNewOrders([]);
                setTab("orders");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              Got it
            </button>
          </div>
        ) : null}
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
          <button
            className="admin-tab"
            role="tab"
            aria-selected={tab === "activity"}
            onClick={() => {
              setTab("activity");
              void refreshActivity();
            }}
          >
            Activity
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
        ) : tab === "menu" ? (
          <>
            {savedMsg ? <div className="banner">{savedMsg}</div> : null}
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.7rem" }}>
              <button
                className="admin-btn admin-btn--solid"
                onClick={() => {
                  setAddOpen((open) => !open);
                  setAddError("");
                }}
                aria-expanded={addOpen}
              >
                {addOpen ? "Close" : "+ Add item"}
              </button>
            </div>
            {addOpen ? (
              <form className="add-item" onSubmit={addItem}>
                <div className="field">
                  <label htmlFor="item-name">Name (English)</label>
                  <input id="item-name" name="name_en" required maxLength={60} placeholder="Pistachio cake" />
                </div>
                <div className="field">
                  <label htmlFor="item-name-ar">Name (Arabic, optional)</label>
                  <input id="item-name-ar" name="name_ar" maxLength={60} placeholder="كيك بالفستق" dir="rtl" />
                </div>
                <div className="field">
                  <label htmlFor="item-category">Category</label>
                  <select
                    id="item-category"
                    name="category"
                    required
                    value={categoryValue}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next === "__new__") {
                        setCatModal(true);
                        setCatError("");
                        return;
                      }
                      setCategoryValue(next);
                    }}
                  >
                    {menuCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name.en}
                      </option>
                    ))}
                    {customCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name_en}
                      </option>
                    ))}
                    <option value="__new__">+ Add a new category</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="item-price">Price (EGP)</label>
                  <input id="item-price" name="price" type="number" min={1} step={1} required placeholder="120" />
                </div>
                <div className="field">
                  <label htmlFor="item-desc">Description (English)</label>
                  <input id="item-desc" name="description_en" maxLength={140} placeholder="Optional" />
                </div>
                <div className="field">
                  <label htmlFor="item-desc-ar">Description (Arabic, optional)</label>
                  <input id="item-desc-ar" name="description_ar" maxLength={140} placeholder="اختياري" dir="rtl" />
                </div>
                <div className="field">
                  <label htmlFor="item-badge">Badge</label>
                  <select id="item-badge" name="badge" defaultValue="">
                    <option value="">None</option>
                    <option value="new">New</option>
                    <option value="bestseller">Bestseller</option>
                  </select>
                </div>
                <div className="field field--full">
                  <label htmlFor="item-photo">Photo</label>
                  <input
                    id="item-photo"
                    name="photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(e) => setPhotoName(e.target.files?.[0]?.name ?? "")}
                  />
                  <small style={{ color: "#7b6a63" }}>
                    {photoName
                      ? `${photoName} — it is shrunk automatically before upload.`
                      : "JPG, PNG or WebP. It is shrunk automatically so the page stays fast."}
                  </small>
                </div>
                {addError ? (
                  <div className="alert alert--error field--full" role="alert">
                    {addError}
                  </div>
                ) : null}
                <div className="field--full" style={{ display: "flex", gap: "0.6rem" }}>
                  <button className="btn" type="submit" disabled={adding}>
                    {adding ? "Adding…" : "Add item"}
                  </button>
                  <button
                    className="admin-btn"
                    type="button"
                    onClick={() => {
                      setAddOpen(false);
                      setAddError("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
            {catModal ? (
              <div className="modal-backdrop" role="presentation" onClick={closeCatModal}>
                <div
                  className="modal"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="cat-modal-title"
                  onClick={(event) => event.stopPropagation()}
                >
                  <form onSubmit={createCategory}>
                    <h2 id="cat-modal-title">New category</h2>
                    <div className="field">
                      <label htmlFor="cat-en">Name (English)</label>
                      <input
                        id="cat-en"
                        value={catName}
                        onChange={(event) => setCatName(event.target.value)}
                        maxLength={40}
                        placeholder="Ramadan sweets"
                        autoFocus
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cat-ar">Name (Arabic, optional)</label>
                      <input
                        id="cat-ar"
                        value={catNameAr}
                        onChange={(event) => setCatNameAr(event.target.value)}
                        maxLength={40}
                        placeholder="حلويات رمضان"
                        dir="rtl"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cat-line">Line under the heading (optional)</label>
                      <input
                        id="cat-line"
                        value={catLine}
                        onChange={(event) => setCatLine(event.target.value)}
                        maxLength={80}
                        placeholder="Crisp shells, silky fillings, fresh fruit"
                      />
                    </div>
                    {catError ? (
                      <div className="alert alert--error" role="alert">
                        {catError}
                      </div>
                    ) : null}
                    <div className="modal__actions">
                      <button className="btn" type="submit" disabled={catSaving}>
                        {catSaving ? "Creating…" : "Create"}
                      </button>
                      <button className="admin-btn" type="button" onClick={closeCatModal}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            ) : null}
            {customCategories.length ? (
              <div className="cat-list">                <span className="cat-list__label">Your categories</span>
                {customCategories.map((cat) => {
                  const count = menu.filter((m) => m.category === cat.id).length;
                  return (
                    <span className="cat-chip" key={cat.id}>
                      <strong>{cat.name_en}</strong>
                      <span>{count === 1 ? "1 item" : `${count} items`}</span>
                      <button
                        className="admin-btn"
                        type="button"
                        onClick={() => void removeCategory(cat.id, cat.name_en)}
                        disabled={saving === `cat:${cat.id}`}
                      >
                        {saving === `cat:${cat.id}` ? "…" : "Delete"}
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : null}
            <div className="menu-filter">
              <label htmlFor="menu-filter">Show</label>
              <select
                id="menu-filter"
                value={menuFilter}
                onChange={(event) => setMenuFilter(event.target.value)}
              >
                <option value="__all">All categories ({menu.length})</option>
                {menuCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name.en} ({menu.filter((m) => m.category === cat.id).length})
                  </option>
                ))}
                {customCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name_en} ({menu.filter((m) => m.category === cat.id).length})
                  </option>
                ))}
              </select>
            </div>
            <div className="menu-table">
              {(menuFilter === "__all" ? menu : menu.filter((m) => m.category === menuFilter)).map((item) => (
                <div className="menu-row" key={item.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.image} alt="" {...photoProps(item.image)} />
                  <div className="menu-row__names">
                    <input
                      className="input-sm name-input"
                      defaultValue={item.name.en}
                      title="Name in English"
                      maxLength={60}
                      onBlur={(event) => {
                        const value = event.target.value.trim();
                        if (value && value !== item.name.en) void saveItem(item, { name_en: value });
                      }}
                    />
                    <input
                      className="input-sm name-input"
                      defaultValue={item.name.ar}
                      title="Name in Arabic (optional)"
                      maxLength={60}
                      dir="rtl"
                      placeholder="بالعربي (اختياري)"
                      onBlur={(event) => {
                        const value = event.target.value.trim();
                        if (value !== item.name.ar) void saveItem(item, { name_ar: value });
                      }}
                    />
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
                  <div className="menu-row__actions">
                    <label className="photo-btn">
                      {photoBusy === item.id ? "Uploading…" : "Change photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={photoBusy === item.id}
                        aria-label={`Change photo for ${item.name.en}`}
                        onChange={(event) => void onPhotoChosen(event, item)}
                      />
                    </label>
                    {customIds.includes(item.id) ? (
                      <button
                        className="admin-btn admin-btn--danger"
                        type="button"
                        onClick={() => void removeItem(item.id, item.name.en)}
                        disabled={saving === item.id}
                      >
                        {saving === item.id ? "Removing…" : "Remove item"}
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {tab === "activity" ? (
          <>
            <div className="menu-row" style={{ display: "block", padding: "0.9rem 1rem" }}>
              <strong style={{ display: "block", marginBottom: "0.4rem" }}>Two-factor sign-in</strong>
              {twofa === null ? (
                <p style={{ margin: 0, color: "#7b6a63", fontSize: "0.85rem" }}>Loading…</p>
              ) : twofa.enabled ? (
                <>
                  <p style={{ margin: "0 0 0.6rem", fontSize: "0.85rem", color: "#7b6a63" }}>
                    On{twofa.enrolledAt ? ` since ${when(twofa.enrolledAt)}` : ""}. Signing in needs the
                    password and a code from your app.
                  </p>
                  {secMsg ? <div className="alert">{secMsg}</div> : null}
                  {secErr ? <div className="alert alert--error">{secErr}</div> : null}
                  <div className="field" style={{ maxWidth: 200 }}>
                    <label htmlFor="offcode">Current code</label>
                    <input
                      id="offcode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={setupCode}
                      onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                    />
                  </div>
                  <div style={{ marginTop: "0.6rem" }}>
                    <button
                      className="admin-btn admin-btn--panel admin-btn--danger"
                      type="button"
                      onClick={() => void disableTwoFactor()}
                      disabled={secBusy || setupCode.length !== 6}
                    >
                      {secBusy ? "Working…" : "Turn off two-factor"}
                    </button>
                  </div>
                </>
              ) : setup ? (
                <>
                  {secMsg ? <div className="alert">{secMsg}</div> : null}
                  {secErr ? <div className="alert alert--error">{secErr}</div> : null}
                  <p style={{ margin: "0 0 0.35rem", fontSize: "0.85rem" }}>
                    <strong>1.</strong> In your authenticator app, choose “add account” and enter this key
                    (or open the link below on this phone).
                  </p>
                  <code
                    style={{
                      display: "block",
                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                      fontSize: "1.05rem",
                      letterSpacing: "0.14em",
                      background: "#faf5ec",
                      border: "1px solid var(--line)",
                      borderRadius: 6,
                      padding: "0.7rem 0.8rem",
                      wordBreak: "break-all",
                      userSelect: "all",
                    }}
                  >
                    {setup.setupKey}
                  </code>
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.6rem" }}>
                    <button className="admin-btn admin-btn--panel" type="button" onClick={() => void copySetupKey()}>
                      Copy key
                    </button>
                    <a className="admin-btn admin-btn--panel" href={setup.otpauth}>
                      Open in the app
                    </a>
                  </div>
                  <p style={{ margin: "0.9rem 0 0.35rem", fontSize: "0.85rem" }}>
                    <strong>2.</strong> Enter the 6-digit code the app shows to finish.
                  </p>
                  <div className="field" style={{ maxWidth: 200 }}>
                    <label htmlFor="setcode">Code from the app</label>
                    <input
                      id="setcode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={setupCode}
                      onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                    />
                  </div>
                  <div style={{ marginTop: "0.6rem" }}>
                    <button
                      className="admin-btn admin-btn--panel admin-btn--solid"
                      type="button"
                      onClick={() => void confirmTwoFactor()}
                      disabled={secBusy || setupCode.length !== 6}
                    >
                      {secBusy ? "Checking…" : "Turn on two-factor"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p style={{ margin: "0 0 0.6rem", fontSize: "0.85rem", color: "#7b6a63" }}>
                    Off. The password alone signs you in. Turn it on and you will also need a 6-digit code
                    from your phone.
                  </p>
                  {secErr ? <div className="alert alert--error">{secErr}</div> : null}
                  {secMsg ? <div className="alert">{secMsg}</div> : null}
                  <button
                    className="admin-btn admin-btn--panel admin-btn--solid"
                    type="button"
                    onClick={() => void startTwoFactor()}
                    disabled={secBusy}
                  >
                    {secBusy ? "Starting…" : "Turn on two-factor"}
                  </button>
                </>
              )}
            </div>

            <h2 style={{ fontSize: "1rem", margin: "1.4rem 0 0.6rem" }}>What happened here</h2>
            {activity.length === 0 ? (
              <p style={{ margin: 0, color: "#7b6a63", fontSize: "0.85rem" }}>
                Nothing recorded yet. Sign-ins and menu changes show up here.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "0.4rem" }}>
                {activity.map((entry, index) => (
                  <div
                    className="menu-row"
                    key={`${entry.at}-${index}`}
                    style={{ display: "block", padding: "0.55rem 0.8rem", fontSize: "0.82rem" }}
                  >
                    <strong>{ACTIVITY_LABELS[entry.kind] ?? entry.kind}</strong>
                    <div style={{ color: "#5a4a44" }}>{entry.detail}</div>
                    <small style={{ color: "#7b6a63" }}>
                      {when(entry.at)}
                      {entry.ip ? ` · ${entry.ip}` : ""}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
