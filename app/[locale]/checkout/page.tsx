import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckoutForm } from "@/components/CheckoutForm";
import { isLocale, t } from "@/lib/i18n";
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

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <p className="eyebrow eyebrow--center" style={{ justifyContent: "center" }}>
            {d.cart.title}
          </p>
          <h1>{d.checkout.title}</h1>
          <p>{d.checkout.subtitle}</p>
        </div>
      </section>
      <CheckoutForm locale={locale} menu={menu} />
    </>
  );
}
