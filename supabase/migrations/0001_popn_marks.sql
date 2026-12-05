-- Marks (ON/OFF) for pop'n charts. A row exists = marked.
create table public.popn_marks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chart_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, chart_id)
);

alter table public.popn_marks enable row level security;

-- Each signed-in user can only see and change their own rows.
-- Anonymous (not signed in) requests get nothing.
create policy "own marks: select" on public.popn_marks
  for select to authenticated using (user_id = (select auth.uid()));

create policy "own marks: insert" on public.popn_marks
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "own marks: delete" on public.popn_marks
  for delete to authenticated using (user_id = (select auth.uid()));
