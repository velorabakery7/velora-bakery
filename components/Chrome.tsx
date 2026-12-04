"use client";

import { usePathname } from "next/navigation";
import { Footer } from "./Footer";
import { Header } from "./Header";
import type { Locale } from "@/lib/site";

/**
 * Site header and footer everywhere except checkout, which stands alone with
 * only the logo, a back-to-basket link and the language toggle.
 */
export function Chrome({ locale, part }: { locale: Locale; part: "top" | "bottom" }) {
  const pathname = usePathname() || "";
  const standalone = /^\/(en|ar)\/checkout(\/|$)/.test(pathname);
  if (standalone) return null;
  if (part === "bottom" && /^\/(en|ar)\/order(\/|$)/.test(pathname)) return null;
  return part === "top" ? <Header locale={locale} /> : <Footer locale={locale} />;
}
