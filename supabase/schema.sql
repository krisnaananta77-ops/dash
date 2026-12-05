-- Daily Progress: tables for sign-in + sync. Run once in Supabase > SQL Editor. Safe to run again.
-- Every row belongs to one user; row level security lets each person read and write only their own rows,
-- which is why the anon key in js/cloud-config.js can be public.

create table if not exists public.entries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (id ~ '^\d{8}-\d{6}-[0-9a-z]{4}$'),
  data       jsonb not null check (pg_column_size(data) < 4096),
  deleted    boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
create index if not exists entries_user_updated on public.entries (user_id, updated_at);

create table if not exists public.user_state (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  planner    jsonb check (pg_column_size(planner) < 262144),
  deep       jsonb check (pg_column_size(deep) < 4096),
  updated_at timestamptz not null default clock_timestamp()
);

-- updated_at moves on every write; the app pulls "everything newer than what I have".
create or replace function public.dp_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists entries_touch on public.entries;
create trigger entries_touch before insert or update on public.entries for each row execute function public.dp_touch();
drop trigger if exists user_state_touch on public.user_state;
create trigger user_state_touch before insert or update on public.user_state for each row execute function public.dp_touch();

alter table public.entries enable row level security;
alter table public.user_state enable row level security;

drop policy if exists "own entries" on public.entries;
create policy "own entries" on public.entries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own state" on public.user_state;
create policy "own state" on public.user_state for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.entries, public.user_state from anon;
grant select, insert, update on public.entries, public.user_state to authenticated;
