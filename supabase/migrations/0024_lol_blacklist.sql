-- /lol blacklist tab: rude players met on the JP server.
-- A snapshot (OP.GG: this season's solo-queue peak, current rank, solo-queue games) of them and of me
-- is kept from when they were recorded, to compare how much each side has grown since.
create table public.lol_blacklist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  puuid text not null,                          -- Riot puuid (stays the same when the Riot ID changes)
  riot_id text not null,                        -- "name#tag" when recorded
  memo text not null default '',                -- what they did
  them jsonb not null,                          -- their snapshot when recorded
  me jsonb not null,                            -- my snapshot when recorded
  created_at timestamptz not null default now(),
  unique (user_id, puuid)
);

alter table public.lol_blacklist enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.lol_blacklist
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.lol_blacklist
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.lol_blacklist
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.lol_blacklist
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
