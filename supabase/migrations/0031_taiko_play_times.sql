-- /taiko: total play time per chart, counted by the timers of the 一覧 and 選曲 pages.
-- Replaces taiko_records.play_minutes (0030), which is no longer used.
create table public.taiko_play_times (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chart text not null,                          -- chartKey() of src/app/taiko/group.ts: "title|difficulty"
  elapsed_ms bigint not null default 0 check (elapsed_ms >= 0),  -- without the current run
  started_at timestamptz,                       -- when the current run started; null = stopped
  primary key (user_id, chart)
);

alter table public.taiko_play_times enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.taiko_play_times
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.taiko_play_times
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.taiko_play_times
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
