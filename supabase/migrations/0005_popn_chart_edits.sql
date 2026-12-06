-- Per-chart edits for /popn: hand-entered real BPM (overrides the computed one) and tags.
-- A chart with no override and no tags has no row.
create table public.popn_chart_edits (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chart_id text not null,
  real_bpm int check (real_bpm > 0),     -- null = use the computed real BPM
  tags text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, chart_id)
);

alter table public.popn_chart_edits enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.popn_chart_edits
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.popn_chart_edits
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.popn_chart_edits
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: delete" on public.popn_chart_edits
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
