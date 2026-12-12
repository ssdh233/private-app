-- /lol-stat: compacted OP.GG games (ranked MID with lane score) as one JSON doc per user.
-- Shape: { "puuid": "...", "games": [{ id, at, type, champ, lane, win }],
--          "newest": "<created_at>", "oldest": "<created_at>", "complete": bool }
-- newest / oldest cover every fetched game (not only kept ones), so 更新 fetches only newer games
-- and backfills older ones until OP.GG runs out (complete).
create table public.lol_stat (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.lol_stat enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.lol_stat
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.lol_stat
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.lol_stat
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
