-- Velora Bakery — Supabase schema
-- Run this once in the Supabase SQL editor (Project → SQL → New query → paste → Run).
-- The site uses the service role key on the server only; there are no public policies.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  created_at timestamptz not null default now(),
  status text not null default 'new'
    check (status in ('new','confirmed','preparing','ready','out_for_delivery','completed','cancelled')),
  customer_name text not null,
  phone text not null,
  email text,
  fulfilment text not null default 'delivery' check (fulfilment in ('delivery','pickup')),
  address text,
  area text,
  delivery_date text,
  delivery_slot text,
  notes text,
  items jsonb not null default '[]'::jsonb,
  subtotal integer not null default 0,
  delivery_fee integer not null default 0,
  total integer not null default 0,
  locale text not null default 'en'
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);

alter table public.orders enable row level security;
-- No policies on purpose: only the server (service role) reads or writes orders.

-- ---------------------------------------------------------------------------
-- Menu (lets the bakery owner change prices / availability from /admin)
-- ---------------------------------------------------------------------------
create table if not exists public.menu_items (
  id text primary key,
  name_en text,
  name_ar text,
  price integer,
  available boolean,
  updated_at timestamptz not null default now()
);

alter table public.menu_items enable row level security;

-- Keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists menu_items_touch on public.menu_items;
create trigger menu_items_touch
  before update on public.menu_items
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Menu seed: the 19 items from the brand brief (prices in EGP)
-- ---------------------------------------------------------------------------
insert into public.menu_items (id, name_en, name_ar, price, available) values
  ('classic-croissant', 'Classic Croissant', 'كرواسون كلاسيك', 35, true),
  ('almond-croissant', 'Almond Croissant', 'كرواسون باللوز', 55, true),
  ('chocolate-croissant', 'Chocolate Croissant', 'كرواسون بالشوكولاتة', 55, true),
  ('pistachio-croissant', 'Pistachio Croissant', 'كرواسون بالفستق', 65, true),
  ('cinnamon-roll', 'Cinnamon Roll', 'رول القرفة', 60, true),
  ('pecan-roll', 'Pecan Roll', 'رول البيكان', 70, true),
  ('babka', 'Chocolate & Hazelnut Babka', 'بابكا الشوكولاتة والبندق', 75, true),
  ('blueberry-cheesecake', 'Blueberry Cheesecake', 'تشيز كيك البلوبيري', 85, true),
  ('chocolate-fudge-cake', 'Chocolate Fudge Cake', 'كيك الشوكولاتة فادج', 85, true),
  ('banana-bread', 'Banana Bread', 'خبز الموز', 55, true),
  ('lemon-tart', 'Lemon Tart', 'تارت الليمون', 65, true),
  ('chocolate-tart', 'Chocolate Tart', 'تارت الشوكولاتة', 70, true),
  ('strawberry-tart', 'Strawberry Tart', 'تارت الفراولة', 75, true),
  ('chocolate-chip-cookie', 'Chocolate Chip Cookie', 'كوكيز قطع الشوكولاتة', 40, true),
  ('double-chocolate-cookie', 'Double Chocolate Cookie', 'كوكيز شوكولاتة مضاعفة', 45, true),
  ('pistachio-cookie', 'Pistachio Cookie', 'كوكيز الفستق', 50, true),
  ('breakfast-box', 'Breakfast Box', 'بوكس الفطار', 180, true),
  ('sweet-box', 'Sweet Box', 'بوكس الحلويات', 250, true),
  ('deluxe-box', 'Deluxe Box', 'بوكس ديلوكس', 350, true)
on conflict (id) do update set
  name_en = excluded.name_en,
  name_ar = excluded.name_ar,
  price = excluded.price;

-- ---------------------------------------------------------------------------
-- Privileges for the server-side service role.
-- Supabase no longer grants table privileges to service_role automatically on
-- tables created from the SQL editor, and RLS is bypassed by that role but the
-- grants are still required.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on public.orders to service_role;
grant all privileges on public.menu_items to service_role;
grant select on public.orders to authenticated;
grant select, update on public.menu_items to anon, authenticated;

-- Added later: email delivery result per order, and admin login attempts.
alter table public.orders add column if not exists email_status text;
create table if not exists public.login_attempts (id bigserial primary key, ip text not null, created_at timestamptz not null default now());
create index if not exists login_attempts_ip_idx on public.login_attempts (ip, created_at desc);
alter table public.login_attempts enable row level security;
grant all privileges on public.login_attempts to service_role;
grant usage, select on sequence public.login_attempts_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Added after launch (these existed only in the live database before):
-- stock tracking, the daily order-number counter and the three functions the
-- API calls. Together with everything above this rebuilds the database.
-- ---------------------------------------------------------------------------
alter table public.menu_items add column if not exists stock_qty integer;

create table if not exists public.order_counters (
  day text primary key,
  n integer not null default 0
);
alter table public.order_counters enable row level security;
grant all privileges on public.order_counters to service_role;

create or replace function public.next_order_number() returns text language plpgsql as $function$
declare d text; num integer;
begin
  d := to_char(now() at time zone 'Africa/Cairo', 'YYMMDD');
  insert into public.order_counters(day, n) values (d, 1)
    on conflict (day) do update set n = public.order_counters.n + 1
    returning n into num;
  return 'VB-' || d || '-' || lpad(num::text, 3, '0');
end;
$function$;

create or replace function public.release_stock(p_items jsonb) returns void language plpgsql as $function$
begin
  update public.menu_items m set stock_qty = m.stock_qty + e.qty
  from (select (x->>'id') as id, coalesce((x->>'qty')::int, 0) as qty from jsonb_array_elements(p_items) x) e
  where m.id = e.id and m.stock_qty is not null and e.qty > 0;
end;
$function$;

create or replace function public.reserve_stock(p_items jsonb) returns jsonb language plpgsql as $function$
declare it record; avail integer;
begin
  perform 1 from public.menu_items m
    where m.id in (select e->>'id' from jsonb_array_elements(p_items) e) order by m.id for update;
  for it in select (e->>'id') as id, coalesce((e->>'qty')::int, 0) as qty from jsonb_array_elements(p_items) e loop
    if it.qty <= 0 then continue; end if;
    select stock_qty into avail from public.menu_items where id = it.id;
    if avail is not null and avail < it.qty then
      return jsonb_build_object('ok', false, 'id', it.id, 'available', avail);
    end if;
  end loop;
  update public.menu_items m set stock_qty = m.stock_qty - e.qty
  from (select (x->>'id') as id, coalesce((x->>'qty')::int, 0) as qty from jsonb_array_elements(p_items) x) e
  where m.id = e.id and m.stock_qty is not null and e.qty > 0;
  return jsonb_build_object('ok', true);
end;
$function$;


-- Order rate limit (added after launch, missing from this file until now: a
-- rebuild without it silently disables the 30-orders-per-hour-per-address guard).
create table if not exists public.order_attempts (
  id bigserial primary key,
  ip text not null,
  created_at timestamptz not null default now()
);
create index if not exists order_attempts_ip_idx on public.order_attempts (ip, created_at desc);
alter table public.order_attempts enable row level security;
grant all privileges on public.order_attempts to service_role;
grant usage, select on sequence public.order_attempts_id_seq to service_role;


-- ---------------------------------------------------------------------------
-- Admin activity log (logins, menu changes). See supabase/admin-activity.sql.
-- ---------------------------------------------------------------------------
create table if not exists public.admin_activity (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  detail text not null default '',
  ip text
);
create index if not exists admin_activity_created_at_idx on public.admin_activity (created_at desc);
alter table public.admin_activity enable row level security;
grant all privileges on public.admin_activity to service_role;
grant usage, select on sequence public.admin_activity_id_seq to service_role;

-- Only the server (service role) may call these.
revoke execute on function public.reserve_stock(jsonb), public.release_stock(jsonb), public.next_order_number() from public, anon, authenticated;
grant execute on function public.reserve_stock(jsonb), public.release_stock(jsonb), public.next_order_number() to service_role;
notify pgrst, 'reload schema';
