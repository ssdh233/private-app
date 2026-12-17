-- /lol review tab: one row per review memo (a bullet) about an OP.GG game.
-- The game's fields are copied in, so a memo still shows its matchup when the game is not fetched.
create table public.lol_review_memos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id text not null,                        -- OP.GG game id
  game_at timestamptz not null,
  champ int not null,                           -- Riot champion id (number)
  opp int,                                      -- lane opponent; null = none (e.g. ARAM)
  position text,                                -- TOP / JUNGLE / MID / ADC / SUPPORT
  win boolean not null,
  game_time text not null default '',           -- in-game time, free form, e.g. "5:30"; '' = none
  genre text not null,                          -- レーン戦 / マクロ / オブジェクト …
  detail text not null check (detail <> ''),
  important boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create index lol_review_memos_user_id_idx on public.lol_review_memos (user_id);

alter table public.lol_review_memos enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.lol_review_memos
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.lol_review_memos
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.lol_review_memos
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.lol_review_memos
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
