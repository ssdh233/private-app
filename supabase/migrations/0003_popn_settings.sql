-- Per-user UI settings for /popn (last used filters). One row per user.
create table public.popn_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  level int,          -- null = all levels
  difficulty text,    -- null = all; 'E' | 'N' | 'H' | 'EX'
  updated_at timestamptz not null default now()
);

alter table public.popn_settings enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.popn_settings
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.popn_settings
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: update" on public.popn_settings
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
