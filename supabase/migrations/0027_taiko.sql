-- /taiko: results of 太鼓の達人, read from screenshots. The picture itself is in Google Drive.
-- Rows are written by the Edge Function `taiko` (service role); the page only reads them.
create table public.taiko_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  difficulty text,                      -- かんたん … おに（裏）; null = unknown
  score int not null check (score >= 0),
  ryou int check (ryou >= 0),
  ka int check (ka >= 0),
  fuka int check (fuka >= 0),
  combo int check (combo >= 0),
  renda int check (renda >= 0),
  shinuchi boolean not null,
  played_at timestamptz not null,       -- when the screenshot was taken
  drive_file_id text not null,
  created_at timestamptz not null default now()
);

create index taiko_records_user_id_played_at_idx on public.taiko_records (user_id, played_at desc);

alter table public.taiko_records enable row level security;

-- Owner only (same account as 0002).
create policy "owner only: select" on public.taiko_records
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

-- Access to Google Drive. No policies: only the Edge Function may see the token.
create table public.taiko_drive (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text,                   -- null = has to be connected again
  folder_id text,
  updated_at timestamptz not null default now()
);

alter table public.taiko_drive enable row level security;
revoke all on public.taiko_drive from anon, authenticated;
