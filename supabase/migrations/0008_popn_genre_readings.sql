-- Corrected readings of /popn genre names (used for あいうえお順 instead of the auto reading).
-- Keyed by genre name (title for charts without a genre), so one fix covers every difficulty.
create table public.popn_genre_readings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  genre text not null,
  reading text not null check (reading <> ''),   -- hiragana
  updated_at timestamptz not null default now(),
  primary key (user_id, genre)
);

alter table public.popn_genre_readings enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.popn_genre_readings
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.popn_genre_readings
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.popn_genre_readings
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.popn_genre_readings
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
