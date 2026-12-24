-- Velora Bakery — admin activity log
--
-- Paste this into the Supabase SQL editor (Project -> SQL -> New query -> Run).
-- Until it exists the app writes the same entries to a capped JSON file in the
-- private menu-data bucket, so the log works either way; running this switches
-- it to the table automatically, with no redeploy.

create table if not exists public.admin_activity (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  detail text not null default '',
  ip text
);

create index if not exists admin_activity_created_at_idx on public.admin_activity (created_at desc);

-- Same rule as every other table here: RLS on, no policies. Only the server
-- (service role) reads or writes the log.
alter table public.admin_activity enable row level security;

grant all privileges on public.admin_activity to service_role;
grant usage, select on sequence public.admin_activity_id_seq to service_role;

notify pgrst, 'reload schema';
