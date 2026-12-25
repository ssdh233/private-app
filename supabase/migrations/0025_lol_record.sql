-- /lol record tab: the days a rank (e.g. Gold 4) was reached, per account. All entered by hand.
-- One row per time it was reached; the number of times is the number of rows.
create table public.lol_record_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (name <> ''),        -- typed in, e.g. "name#tag"
  created_at timestamptz not null default now()
);

create table public.lol_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null references public.lol_record_accounts (id) on delete cascade,
  tier text not null,                           -- IRON … CHALLENGER
  division int check (division between 1 and 4), -- null = Master and above
  reached_on date not null,
  created_at timestamptz not null default now()
);

create index lol_record_accounts_user_id_idx on public.lol_record_accounts (user_id);
create index lol_records_user_id_idx on public.lol_records (user_id);
create index lol_records_account_id_idx on public.lol_records (account_id);

-- Owner only (same account as 0002).
alter table public.lol_record_accounts enable row level security;

create policy "owner only: select" on public.lol_record_accounts
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.lol_record_accounts
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: update" on public.lol_record_accounts
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: delete" on public.lol_record_accounts
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

alter table public.lol_records enable row level security;

create policy "owner only: select" on public.lol_records
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: insert" on public.lol_records
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: update" on public.lol_records
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: delete" on public.lol_records
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
