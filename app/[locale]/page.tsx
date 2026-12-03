import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, t, formatPrice } from "@/lib/i18n";
import { getCategories, getMenu } from "@/lib/store";
import { site } from "@/lib/site";
import { ProductCard } from "@/components/ProductCard";
import { Arrow, Wheat } from "@/components/icons";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title:
      locale === "ar"
        ? "ڤيلورا بيكري — مخبوزات حرفية وحلويات دافئة"
        : "Velora Bakery — Artisan Bakes & Sweet Comforts",
  };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const d = t(locale);
  const [menu, categories] = await Promise.all([getMenu(), getCategories()]);

  const bestsellers = menu.filter((m) => m.badge === "bestseller").slice(0, 4);
  const boxes = menu.filter((m) => m.category === "boxes");

  return (
    <>
      <section className="hero">
        <div className="hero__media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/velora-hero.jpg" alt="" aria-hidden="true" />
        </div>
        <div className="container hero__inner">
          <div className="hero__content">
            <p className="eyebrow hero__eyebrow">{d.hero.eyebrow}</p>
            <h1>{d.hero.title}</h1>
            <p className="hero__body">{d.hero.body}</p>
            <div className="hero__actions">
              <Link href={`/${locale}/menu`} className="btn btn--light">
                {d.hero.cta}
              </Link>
              <Link
                href={`/${locale}/menu#boxes`}
                className="btn btn--outline"
                style={{ color: "var(--cream)", borderColor: "rgba(250,245,236,0.4)" }}
              >
                {d.hero.cta2}
              </Link>
            </div>
          </div>
        </div>
        <span className="hero__scroll">{d.hero.scroll}</span>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee__track">
          {[...d.marquee, ...d.marquee].map((word, i) => (
            <span key={i}>{word}</span>
          ))}
        </div>
      </div>

      <section className="section intro">
        <div className="container intro__grid">
          <div className="intro__media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/velora-story.jpg" alt={d.story.title} />
          </div>
          <div>
            <p className="eyebrow">{d.intro.eyebrow}</p>
            <h2>{d.intro.title}</h2>
            <p className="lead">{d.intro.body}</p>
            <ul className="intro__points">
              {d.intro.points.map((p) => (
                <li key={p.title}>
                  <Wheat size={20} />
                  <div>
                    <h3>{p.title}</h3>
                    <p>{p.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="section categories">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">{d.categories.eyebrow}</p>
              <h2>{d.categories.title}</h2>
            </div>
            <Link href={`/${locale}/menu`} className="link-arrow">
              {d.categories.viewAll} <Arrow size={15} />
            </Link>
          </div>
          <div className="category-grid">
            {categories.map((cat) => {
              const count = menu.filter((m) => m.category === cat.id).length;
              return (
                <Link key={cat.id} href={`/${locale}/menu#${cat.id}`} className="category-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cat.image} alt={cat.name[locale]} loading="lazy" />
                  <span className="category-card__count">
                    {count} {locale === "ar" ? "منتج" : "items"}
                  </span>
                  <div className="category-card__body">
                    <h3>{cat.name[locale]}</h3>
                    <p>{cat.blurb[locale]}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">{d.bestsellers.eyebrow}</p>
              <h2>{d.bestsellers.title}</h2>
            </div>
            <Link href={`/${locale}/menu`} className="link-arrow">
              {d.bestsellers.viewAll} <Arrow size={15} />
            </Link>
          </div>
          <div className="products">
            {bestsellers.map((item) => (
              <ProductCard key={item.id} item={item} locale={locale} />
            ))}
          </div>
        </div>
      </section>

      <section className="section boxes">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">{d.boxes.eyebrow}</p>
              <h2>{d.boxes.title}</h2>
              <p className="lead" style={{ marginTop: "0.8rem" }}>
                {d.boxes.body}
              </p>
            </div>
            <Link
              href={`/${locale}/menu#boxes`}
              className="link-arrow"
              style={{ color: "var(--gold-light)", borderColor: "rgba(211,182,137,0.5)" }}
            >
              {d.boxes.cta} <Arrow size={15} />
            </Link>
          </div>
          <div className="box-grid">
            {boxes.map((box) => (
              <article className="box-card" key={box.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={box.image} alt={box.name[locale]} loading="lazy" />
                <div className="box-card__body">
                  <h3>{box.name[locale]}</h3>
                  <p>{box.description[locale]}</p>
                  <div className="box-card__foot">
                    <span className="box-card__price">{formatPrice(box.price, locale)}</span>
                    <Link
                      href={`/${locale}/menu#boxes`}
                      className="btn btn--light"
                      style={{ padding: "0.6rem 1.1rem" }}
                    >
                      {d.menu.add}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head section-head--center">
            <p className="eyebrow eyebrow--center">{d.how.eyebrow}</p>
            <h2>{d.how.title}</h2>
          </div>
          <div className="steps">
            {d.how.steps.map((step, i) => (
              <div className="step" key={step.title}>
                <span className="step__num">0{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section visit" style={{ background: "var(--cream-2)" }}>
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">{d.visit.eyebrow}</p>
              <h2>{d.visit.title}</h2>
            </div>
          </div>
          <div className="visit__grid">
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
              <a
                href={site.address.mapUrl}
                className="btn btn--outline"
                target="_blank"
                rel="noreferrer noopener"
              >
                {d.visit.directions}
              </a>
            </div>
            <div className="visit-map">
              <div>
                <p>Velora Bakery</p>
                <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                  {site.address.line1[locale]} · {site.address.line2[locale]}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
