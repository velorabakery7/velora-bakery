import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isLocale, t } from "@/lib/i18n";
import { OrderLookup } from "@/components/OrderLookup";

export function generateStaticParams() {
  return [{ locale: "en" }, { locale: "ar" }];
}

export default async function OrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);

  return (
    <Suspense
      fallback={
        <div className="container confirm">
          <p className="lead">{d.common.loading}</p>
        </div>
      }
    >
      <OrderLookup locale={locale} />
    </Suspense>
  );
}
