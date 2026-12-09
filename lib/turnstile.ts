"use client";

import { site } from "./site";

/**
 * Cloudflare Turnstile on the checkout.
 *
 * The widget is rendered once the checkout is on screen. In the "managed" mode
 * configured in the Cloudflare dashboard most visitors never see it: it solves
 * in the background and hands back a token. The token goes with the order and
 * the API checks it with Cloudflare before anything is written.
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  getResponse: (id?: string) => string | undefined;
  reset: (id?: string) => void;
  execute: (id?: string) => void;
};

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<TurnstileApi | null> | null = null;

function api(): TurnstileApi | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile ?? null;
}

export function loadTurnstile(): Promise<TurnstileApi | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const ready = api();
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    const done = () => resolve(api());
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    if (existing) {
      existing.addEventListener("load", done);
      existing.addEventListener("error", () => resolve(null));
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = done;
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return loading;
}

export function renderTurnstile(el: HTMLElement): string | null {
  const ts = api();
  if (!ts) return null;
  try {
    return ts.render(el, {
      sitekey: site.turnstileSiteKey,
      // Invisible: the visitor sees nothing at all. Cloudflare still checks the
      // request and hands back a token for the server to verify.
      size: "invisible",
    });
  } catch {
    return null;
  }
}

/** The token from the widget, waiting a few seconds for it to be solved. */
export async function turnstileToken(widgetId: string | null, timeoutMs = 12000): Promise<string> {
  const ts = api();
  if (!ts || !widgetId) return "";
  const read = () => ts.getResponse(widgetId) ?? "";
  const first = read();
  if (first) return first;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const token = read();
    if (token) return token;
  }
  return "";
}

export function resetTurnstile(widgetId: string | null) {
  const ts = api();
  if (!ts || !widgetId) return;
  try {
    ts.reset(widgetId);
  } catch {
    /* nothing to reset */
  }
}
