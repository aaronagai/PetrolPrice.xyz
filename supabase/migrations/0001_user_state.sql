-- Per-user dashboard state: garage, fuel log, pinned markets, home countries,
-- display preferences. Everything the app keeps in localStorage today.
--
-- Run once in the Supabase SQL editor (project qaqpfltcohryfprcqhyq):
--   https://supabase.com/dashboard/project/qaqpfltcohryfprcqhyq/sql/new
--
-- The browser reads and writes this table directly through PostgREST with the
-- signed-in user's own token. There is no server endpoint in the middle, so RLS
-- is the entire access-control story — a missing policy here is a data leak,
-- not an inconvenience. Every policy below is scoped to `auth.uid() = user_id`.

create table if not exists public.user_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb       not null default '{}'::jsonb,
  -- Monotonic per user. The client pulls when the server's version is ahead of
  -- what it last saw, which is what makes two devices converge without polling
  -- the whole blob for equality.
  version    bigint      not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.user_state enable row level security;

-- Postgres has no `create policy if not exists`, so drop first to keep this
-- file re-runnable.
drop policy if exists "user_state_select_own" on public.user_state;
drop policy if exists "user_state_insert_own" on public.user_state;
drop policy if exists "user_state_update_own" on public.user_state;

create policy "user_state_select_own" on public.user_state
  for select using (auth.uid() = user_id);

create policy "user_state_insert_own" on public.user_state
  for insert with check (auth.uid() = user_id);

create policy "user_state_update_own" on public.user_state
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- No delete policy: signing out must never be able to wipe the row, and account
-- deletion cascades from auth.users anyway.

-- Keep updated_at honest even if a client forgets to send it.
create or replace function public.user_state_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_state_touch on public.user_state;
create trigger user_state_touch
  before insert or update on public.user_state
  for each row execute function public.user_state_touch();
