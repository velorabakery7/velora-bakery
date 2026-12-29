# Deploying Velora Bakery

The site is a static Next.js export served by Cloudflare Pages, with the JSON API
in `functions/api/[[path]].ts` (Pages Functions, same origin at `/api/*`) talking
to Supabase.

## Build

    npm run build:static        # writes out/

## Host: Cloudflare Pages

- Project: connect this GitHub repo, branch `main`
- Build command: `npm run build:static`
- Output directory: `out`
- Environment variables (Settings -> Environment variables):
  - `SUPABASE_URL` = https://ydajxejjmovvebghvddz.supabase.co
  - `SUPABASE_SERVICE_ROLE_KEY` (Supabase dashboard -> Settings -> API keys -> service_role)
  - `ADMIN_PASSWORD` (the admin page password)
  - `ADMIN_SESSION_SECRET` (any long random string)
  - `RESEND_API_KEY`, `ORDER_EMAIL_TO`, `ORDER_EMAIL_FROM` once order email is set up

## Local check

    printf 'SUPABASE_URL=...\nSUPABASE_SERVICE_ROLE_KEY=...\nADMIN_PASSWORD=...\nADMIN_SESSION_SECRET=...\n' > .dev.vars
    npx wrangler pages dev out --port 8788
    curl http://127.0.0.1:8788/api/menu

## Database

`supabase/schema.sql` holds the tables, RLS and the `service_role` grants.
Supabase no longer grants table privileges to `service_role` automatically; the
grants at the end of that file are required or every API call returns 403.

## Hosts

Cloudflare Pages is the only host. The old Netlify project (`velora-bakery-eg`)
was deleted on 3 December 2026, along with `netlify.toml`, and the Next API route
handlers and `lib/auth.ts` that only that host used were deleted on 28 December
2026: they carried a second, weaker admin login (an unsalted SHA-256 compare with
no lockout and no two-factor). Do not reintroduce a server build. The one API is
the Pages Function in `functions/api`, and the one admin login is in it too.

## Per-item stock

`menu_items.stock_qty` holds the units left. `null` means unlimited (no tracking),
`0` means sold out. The admin Menu tab has an "in stock" box next to each price;
clearing it sets the item back to unlimited.

Ordering is atomic. Two Postgres functions do the work, so two customers cannot
take the same last unit:

- `reserve_stock(p_items jsonb)` locks the tracked rows (`for update`, ordered by
  id so concurrent orders cannot deadlock), returns
  `{"ok": false, "id": ..., "available": n}` when a line is short, and otherwise
  decrements every tracked line in one transaction.
- `release_stock(p_items jsonb)` gives the units back; the API calls it when an
  order insert fails and when an admin cancels an order.

Order numbers come from `next_order_number()` and the `order_counters` table, so
two orders placed in the same second get different numbers instead of colliding.

Applying this to a fresh Supabase project means running the SQL in the SQL editor:
the `menu_items.stock_qty` column, both stock functions, the `order_counters`
table and `next_order_number()`, plus `grant execute` on each function to
`service_role` and `grant select, insert, update on order_counters to service_role`.

## Rollback and restore

Written down so nobody has to remember it under pressure.

- **Rollback a bad deploy:** Cloudflare dashboard → Workers & Pages → `velora-bakery` → Deployments → pick the last good one → "Rollback to this deployment". Deployments are immutable, so this restores the exact code and assets.
- **Known good deployment at the time of the Dec 24 security pass:** `db08428d` (before the admin add-item launch). Newer, also verified: `00ccdd03`.
- **Roll back a bad data change:** every night at 01:17 UTC (03:17 Cairo) the workflow "Nightly backup" exports to the private repo `velorabakery7/velora-bakery-backups`:
  - the `orders`, `menu_items` and `order_counters` tables, into `backups/YYYY-MM-DD.json` and `backups/latest.json`;
  - the menu storage objects the site actually reads: `menu-data/items.json`, `menu-data/categories.json`, `menu-data/images.json`, and every photo under `menu/img/`. The two hot chocolates live only in `items.json` and never in the `menu_items` table, so the table dump alone would restore a menu missing them. Small JSON files are inlined in the daily file; photos are stored once by sha256 in `bucket/` and referenced, which keeps a daily file around 20 KB.

  Restore with that repo's `scripts/restore.py`: run it with `--dry-run` first to see the row counts and the object list with checksums checked, then run it for real. It upserts the tables on their primary keys and re-uploads the storage objects. `--only orders` or `--only buckets` narrows it. The buckets must exist with their original settings first (`menu-data` private, `application/json`, 1 MB; `menu` public, jpeg/png/webp/json, 5 MB); a restore uploads each object with the mime type recorded at backup time.
  - Not covered, on purpose: `menu-data/admin-2fa.json` (the two-factor secret; if it is lost, delete the file and re-enrol) and `menu-data/activity.json` (a rolling admin log). Photos and menu JSON are covered, so a restore returns the shop as customers see it.
- **Database rebuild:** `supabase/schema.sql` is the complete definition (tables, RLS, grants, functions). Run it in the SQL editor; it is idempotent.

## Security notes for this build

- Secrets live only in Cloudflare Pages environment variables. `.dev.vars` is gitignored and never built into `out/`.
- The browser gets no Supabase key at all: every read and write goes through the Pages Function at `/api/*`, which holds the service role key server-side.
- RLS is enabled on every table with **no** policies, so anon and authenticated roles can read nothing; the service role bypasses RLS by design.
- `ADMIN_PASSWORD_HASH` (pbkdf2) is supported and preferred over the plaintext `ADMIN_PASSWORD`. Set the hash and delete the plaintext variable to stop keeping the password in an env var.
- Admin sessions: HMAC-signed, HttpOnly, Secure, SameSite=Strict, 12-hour expiry; sign-out clears the cookie.
- Login is locked out for 15 minutes after 5 wrong passwords from one address; order creation needs a Turnstile token plus 30 orders/hour/address.
- Any non-production build must set `STAGING_NOINDEX=1` so `npm run build:static` adds `X-Robots-Tag: noindex` and a full-disallow `robots.txt`.

### Turnstile hostnames (Dec 28)

- The widget is bound to a **hostname list** in the Cloudflare dashboard (Turnstile > the widget > Settings > Hostnames). If the live host is not on that list the widget still renders, but it issues no token, so every real customer is told "We could not confirm you are a person" while the Function correctly answers 400 to a tokenless POST. Nothing in the API logs points at the widget, so it reads exactly like a wrong secret.
- Check the hostname list before touching `TURNSTILE_SECRET`. Every host that serves checkout must be listed: `velorabakery.com`, `www.velorabakery.com`, and the `pages.dev` host for previews and staging if orders can be placed there.
- The Function tells the two apart: `turnstile: order arrived with no token` means the widget handed the page nothing (hostname list, CSP, or script blocked); `turnstile: siteverify rejected [...]` carries Cloudflare's own error code, and `invalid-input-secret` is the only one that means a bad secret.
- Dec 28: the dashboard showed 14 challenges and 6 solved with no siteverify traffic at all. The live host was missing from the widget's hostname list. Adding it fixed checkout with no code change and no deploy.

### Admin sign-in (Dec 24)

- The admin password is stored **hashed** in `ADMIN_PASSWORD_HASH`, never in plain text. Format: `pbkdf2$sha256$<iterations>$<salt b64>$<hash b64>`. Cloudflare Workers rejects PBKDF2 above **100,000 iterations**, so use exactly 100,000; the app refuses a higher count instead of failing at sign-in.
- Two-factor is off until the owner turns it on in the admin (Activity tab). The TOTP secret is stored in the private `menu-data` bucket (`admin-2fa.json`), so enrolment needs no redeploy and no env change. Turning it off needs a current code; if the phone is lost, delete `admin-2fa.json` with the service key.
- Activity log: `supabase/admin-activity.sql` creates `public.admin_activity` (RLS on, no policies, service role only). Until that table exists the same entries go to `activity.json` in the private bucket, capped at 200. Run the SQL once and the log switches over with no redeploy.
