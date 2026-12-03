"use client";

import { useEffect } from "react";

export function LocaleHtml({ locale }: { locale: "en" | "ar" }) {
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  return null;
}
