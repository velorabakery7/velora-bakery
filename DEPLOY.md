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

## Netlify

The old Netlify project (`velora-bakery-eg`) was deleted on 3 December 2026,
along with `netlify.toml`. Netlify is unreachable on Egyptian ISPs and its
free plan charged credits per deploy, so Cloudflare Pages is the only host.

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
