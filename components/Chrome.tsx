"use client";

import { usePathname } from "next/navigation";
import { Footer } from "./Footer";
import { Header } from "./Header";
import type { Locale } from "@/lib/site";

/**
 * Site header and footer everywhere except checkout, which stands alone with
 * only the logo, a back-to-basket link and the language toggle.
 */
export function Chrome({ locale }: { locale: Locale }) {
  const pathname = usePathname() || "";
  const standalone = /^\/(en|ar)\/checkout(\/|$)/.test(pathname);
  if (standalone) return null;
  return (
    <>
      <Header locale={locale} />
      <Footer locale={locale} />
    </>
  );
}
