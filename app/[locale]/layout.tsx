import { notFound } from "next/navigation";
import { CartProvider } from "@/components/CartProvider";
import { CartDrawer } from "@/components/CartDrawer";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { LocaleHtml } from "@/components/LocaleHtml";
import { isLocale, t } from "@/lib/i18n";
import { getMenu } from "@/lib/store";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return [{ locale: "en" }, { locale: "ar" }];
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);
  const menu = await getMenu();

  return (
    <div dir={d.dir} lang={locale}>
      <LocaleHtml locale={locale} />
      <CartProvider>
        <Header locale={locale} />
        <main>{children}</main>
        <Footer locale={locale} />
        <CartDrawer locale={locale} menu={menu} />
      </CartProvider>
    </div>
  );
}
