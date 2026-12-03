# Velora Bakery — website

A complete ordering site for Velora Bakery (Alexandria): bilingual storefront (English + Arabic with RTL), menu, basket, checkout with delivery or pickup, order confirmation, and a password-protected admin dashboard for orders and menu prices.

Built with Next.js 16 (App Router), React 19 and Supabase. It runs without Supabase in development (orders go to a local JSON file); production should use Supabase.

## Run locally

```bash
npm install
cp .env.example .env.local     # then edit the values
npm run dev                    # http://localhost:3000
```

Admin: http://localhost:3000/admin — the password is `ADMIN_PASSWORD` from `.env.local` (default in development: `velora-admin`).

## Environment variables

| Variable | What it is |
| --- | --- |
| `ADMIN_PASSWORD` | Password for `/admin`. Change it before going live. |
| `ADMIN_SESSION_SECRET` | Any long random string. Signs the admin cookie. |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` — copy it with the dashboard's Copy button, don't retype it. |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key. Server-side only. Never expose it to the browser. |

If `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are missing, the site still runs and stores orders in `data/orders.json` (or `/tmp/velora-data` on a serverless host). The admin dashboard shows a banner when it is in that local mode. Local mode is for development and previews only: serverless filesystems are temporary, so real orders need Supabase.

## Supabase setup

1. Create a project (region: closest to Egypt, e.g. `eu-central-1`).
2. SQL → New query → paste `supabase/schema.sql` → Run. This creates `orders` and `menu_items` and seeds the 19 menu items.
3. Settings → API → copy the Project URL and the `service_role` key into the host's environment variables.
4. Redeploy. The admin banner should read "Connected to Supabase."

## Deploy on Netlify

1. Push this folder to a GitHub repository.
2. Netlify → Add new site → Import from Git → pick the repo.
3. Build command `npm run build`, publish directory `.next`. `netlify.toml` already sets these.
4. Site configuration → Environment variables: add the four variables above.
5. Deploy. Netlify's OpenNext adapter runs the App Router, route handlers and server rendering automatically.

Deploy Previews are created for every branch/PR, so the site can be reviewed on a preview URL before the production domain is connected.

## Where to change things

| What | Where |
| --- | --- |
| Menu items, prices, descriptions, images | `lib/menu.ts` (and `/admin` → Menu for price/availability after launch) |
| Address, hours, delivery fee, minimum order, areas, socials | `lib/site.ts` |
| English copy | `lib/i18n.ts` → `en` |
| Arabic copy | `lib/i18n.ts` → `ar` |
| Colours, type, spacing | `app/globals.css` (`:root` variables) |
| Product photos | `public/images/` — same filenames, any size |

### Placeholders that must be confirmed before launch

These are marked `PLACEHOLDER` in `lib/site.ts`:

- Opening hours
- Phone number and email (left empty, so the contact rows hide themselves)
- Delivery fee (30 EGP), free delivery over 400 EGP, minimum order (150 EGP), delivery areas
- Instagram / Facebook links (left empty; the footer icons point to `#`)
- Product photography is AI-generated in the brand palette and should be replaced with the bakery's own photos

Customer reviews are intentionally absent: the brand brief says not to invent reviews. `site.testimonials` is an empty array and the section is not rendered; fill it with real quotes when they exist.

## Notes

- Prices are integers in EGP everywhere; totals are recomputed on the server from the menu, so a tampered basket can't change what is charged.
- Orders are cash-on-delivery / pay-on-collection for now; no card processing is wired up.
- The admin cookie is signed with `ADMIN_SESSION_SECRET` and lasts 12 hours.
