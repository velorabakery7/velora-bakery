import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, t } from "@/lib/i18n";
import { site } from "@/lib/site";
import { Arrow } from "@/components/icons";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: locale === "ar" ? "حكايتنا" : "Our Story" };
}

export default async function StoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <p className="eyebrow eyebrow--center" style={{ justifyContent: "center" }}>
            {d.story.eyebrow}
          </p>
          <h1>{d.story.title}</h1>
        </div>
      </section>

      <section className="section">
        <div className="container story__grid">
          <div className="story__media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/velora-story.jpg" alt={d.story.title} />
          </div>
          <div className="story__body">
            {d.story.body.map((p, i) => (
              <p key={i} style={{ fontSize: "1.02rem" }}>
                {p}
              </p>
            ))}
            <p className="story__quote">{d.story.quote}</p>
            <div style={{ display: "flex", gap: "0.8rem", flexWrap: "wrap", marginTop: "2rem" }}>
              <Link href={`/${locale}/menu`} className="btn">
                {d.hero.cta}
              </Link>
              <Link href={`/${locale}/visit`} className="btn btn--outline">
                {d.nav.visit} <Arrow size={14} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ background: "var(--cream-2)" }}>
        <div className="container">
          <div className="steps">
            {d.intro.points.map((p, i) => (
              <div className="step" key={p.title}>
                <span className="step__num">0{i + 1}</span>
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container" style={{ maxWidth: 720 }}>
          <p className="eyebrow">{d.visit.address}</p>
          <address style={{ fontStyle: "normal", fontSize: "1.05rem", marginBottom: "1.5rem" }}>
            {site.address.line1[locale]} · {site.address.line2[locale]}
          </address>
          <a href={site.address.mapUrl} className="link-arrow" target="_blank" rel="noreferrer noopener">
            {d.visit.directions} <Arrow size={15} />
          </a>
        </div>
      </section>
    </>
  );
}
