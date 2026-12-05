"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { t, otherLocale, ENGLISH_ONLY } from "@/lib/i18n";
import type { Locale } from "@/lib/site";
import { useCart } from "./CartProvider";
import { Basket, Burger, Close, Leaf } from "./icons";

export function Header({ locale }: { locale: Locale }) {
  const d = t(locale);
  const pathname = usePathname();
  const { count, setOpen } = useCart();
  const [navOpen, setNavOpen] = useState(false);

  const links = [
    { href: `/${locale}`, label: d.nav.home },
    { href: `/${locale}/menu`, label: d.nav.menu },
    { href: `/${locale}/story`, label: d.nav.story },
    { href: `/${locale}/visit`, label: d.nav.visit },
  ];

  const other = otherLocale(locale);
  const rest = pathname.replace(/^\/(en|ar)/, "");
  const langHref = `/${other}${rest || ""}`;

  return (
    <header className="header">
      <div className="container header__inner">
        <Link href={`/${locale}`} className="brand" aria-label="Velora Bakery">
          <Leaf size={22} />
          <span>
            Velora
            <span className="brand__sub">Bakery</span>
          </span>
        </Link>

        <nav className={`nav ${navOpen ? "nav--open" : ""}`} aria-label="Main">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname === l.href ? "page" : undefined}
              onClick={() => setNavOpen(false)}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="header__actions">
          {!ENGLISH_ONLY && (
            <Link className="lang-btn" href={langHref} aria-label={d.langLabel}>
              {d.langLabel}
            </Link>
          )}
          <button
            className="icon-btn cart-btn"
            onClick={() => setOpen(true)}
            aria-label={`${d.cart.title} (${count})`}
          >
            <Basket size={21} />
            {count > 0 && <span className="cart-count">{count}</span>}
          </button>
          <button
            className="icon-btn nav-toggle"
            onClick={() => setNavOpen((v) => !v)}
            aria-label={d.common.menu}
            aria-expanded={navOpen}
          >
            {navOpen ? <Close size={20} /> : <Burger size={22} />}
          </button>
        </div>
      </div>
    </header>
  );
}
