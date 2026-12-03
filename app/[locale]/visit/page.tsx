import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, t, formatPrice } from "@/lib/i18n";
import { site } from "@/lib/site";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: locale === "ar" ? "زورونا" : "Visit" };
}

export default async function VisitPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <p className="eyebrow eyebrow--center" style={{ justifyContent: "center" }}>
            {d.visit.eyebrow}
          </p>
          <h1>{d.visit.title}</h1>
          <p>{site.pickup.slot[locale]}</p>
        </div>
      </section>

      <section className="section">
        <div className="container visit__grid">
          <div className="visit-card">
            <div className="visit-row">
              <h3>{d.visit.address}</h3>
              <address>
                {site.address.line1[locale]}
                <br />
                {site.address.line2[locale]}
              </address>
            </div>
            <div className="visit-row">
              <h3>{d.visit.hours}</h3>
              <ul>
                {site.hours[locale].map((h) => (
                  <li key={h.days}>
                    <strong>{h.days}</strong>
                    <span>{h.time}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="visit-row">
              <h3>{d.checkout.delivery} &amp; {d.checkout.pickup}</h3>
              <ul>
                {site.delivery.zones.map((z) => (
                  <li key={z.id}>
                    <strong>{z.name[locale]}</strong>
                    <span>{formatPrice(z.fee, locale)}</span>
                  </li>
                ))}
              </ul>
              <p style={{ color: "var(--muted)", fontSize: "0.92rem" }}>{d.checkout.pickupNote}</p>
            </div>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <a
                href={site.address.mapUrl}
                className="btn btn--outline"
                target="_blank"
                rel="noreferrer noopener"
              >
                {d.visit.directions}
              </a>
              <Link href={`/${locale}/menu`} className="btn">
                {d.hero.cta}
              </Link>
            </div>
          </div>
          <div className="visit-map">
            <div>
              <p>Velora Bakery</p>
              <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                {site.address.line2[locale]}
              </span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
