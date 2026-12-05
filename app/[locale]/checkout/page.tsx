import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/CheckoutForm";
import { Arrow, Leaf } from "@/components/icons";
import { ENGLISH_ONLY, isLocale, otherLocale, t } from "@/lib/i18n";
import { getMenu } from "@/lib/store";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: locale === "ar" ? "إتمام الطلب" : "Checkout" };
}

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);
  const menu = await getMenu();
  const other = otherLocale(locale);

  return (
    <>
      <div className="checkout-bar">
        <div className="container checkout-bar__inner">
          <Link href={`/${locale}`} className="brand" aria-label="Velora Bakery">
            <Leaf size={20} />
            <span>
              Velora
              <span className="brand__sub">Bakery</span>
            </span>
          </Link>
          <div className="checkout-bar__actions">
            <Link href={`/${locale}/menu`} className="checkout-back">
              <Arrow size={14} />
              {d.checkout.backToBasket}
            </Link>
            {!ENGLISH_ONLY && (
              <Link className="lang-btn" href={`/${other}/checkout`} aria-label={d.langLabel}>
                {d.langLabel}
              </Link>
            )}
          </div>
        </div>
      </div>
      <CheckoutForm locale={locale} menu={menu} />
    </>
  );
}
