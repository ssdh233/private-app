-- /anime: one row per watched anime (title + sub = a season / part / sequel).
create table public.anime (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  sub text not null default '',                 -- 第1期 / 第2期 / subtitle of a sequel; '' = none
  thumbnail text,                               -- image URL
  genres text[] not null default '{}',
  studio text,
  aired_year int check (aired_year between 1900 and 2200),
  aired_season text check (aired_season in ('冬', '春', '夏', '秋')),
  watched text,                                 -- free form, e.g. "2024-03" or "2019頃"
  flags text[] not null default '{}',
  anilist_id int,                               -- the AniList entry the fields were filled from
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index anime_user_id_idx on public.anime (user_id);

alter table public.anime enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.anime
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.anime
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.anime
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.anime
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
