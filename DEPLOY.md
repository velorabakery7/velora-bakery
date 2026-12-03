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
  - `ADMIN_PASSWORD` (the /admin password)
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
