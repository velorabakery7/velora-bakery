import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MenuBrowser } from "@/components/MenuBrowser";
import { isLocale, t } from "@/lib/i18n";
import { menu as staticMenu, categories as staticCategories } from "@/lib/menu";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: locale === "ar" ? "المنيو" : "The Menu" };
}

export default async function MenuPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);
  const menu = staticMenu;
  const categories = staticCategories;

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <p className="eyebrow eyebrow--center" style={{ justifyContent: "center" }}>
            {d.categories.eyebrow}
          </p>
          <h1>{d.menu.title}</h1>
          <p>{d.menu.subtitle}</p>
        </div>
      </section>
      <MenuBrowser locale={locale} menu={menu} categories={categories} />
    </>
  );
}
