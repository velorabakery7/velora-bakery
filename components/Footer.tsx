import Link from "next/link";
import { t } from "@/lib/i18n";
import { site } from "@/lib/site";
import type { Locale } from "@/lib/site";
import { Facebook, Instagram, Leaf } from "./icons";

export function Footer({ locale }: { locale: Locale }) {
  const d = t(locale);
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div>
            <span className="brand">
              <Leaf size={20} />
              <span>
                Velora
                <span className="brand__sub">Bakery</span>
              </span>
            </span>
            <p className="footer__tagline">{d.footer.tagline}</p>
            <div className="socials">
              <a
                href={site.instagram || "#"}
                aria-label="Instagram"
                aria-disabled={!site.instagram}
                rel="noreferrer noopener"
              >
                <Instagram />
              </a>
              <a
                href={site.facebook || "#"}
                aria-label="Facebook"
                aria-disabled={!site.facebook}
                rel="noreferrer noopener"
              >
                <Facebook />
              </a>
            </div>
          </div>

          <div>
            <h4>{d.footer.shop}</h4>
            <ul>
              <li><Link href={`/${locale}/menu`}>{d.nav.menu}</Link></li>
              <li><Link href={`/${locale}/menu#boxes`}>{d.boxes.eyebrow}</Link></li>
              <li><Link href={`/${locale}/checkout`}>{d.cart.checkout}</Link></li>
            </ul>
          </div>

          <div>
            <h4>{d.footer.about}</h4>
            <ul>
              <li><Link href={`/${locale}/story`}>{d.nav.story}</Link></li>
              <li><Link href={`/${locale}/visit`}>{d.nav.visit}</Link></li>
              <li><Link href={`/${locale}/menu`}>{d.categories.eyebrow}</Link></li>
            </ul>
          </div>

          <div>
            <h4>{d.footer.contact}</h4>
            <ul>
              <li>
                {site.address.line1[locale]}<br />
                {site.address.line2[locale]}
              </li>
              {site.phone ? <li><a href={`tel:${site.phone}`}>{site.phone}</a></li> : null}
              {site.email ? <li><a href={`mailto:${site.email}`}>{site.email}</a></li> : null}
              {!site.phone && !site.email ? <li>{d.footer.placeholder}</li> : null}
            </ul>
          </div>
        </div>

        <div className="footer__bottom">
          <span>© {year} Velora Bakery. {d.footer.rights}</span>
          <span>{site.tagline[locale]}</span>
        </div>
      </div>
    </footer>
  );
}
