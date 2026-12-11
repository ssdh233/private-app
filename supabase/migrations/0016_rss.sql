-- /rss: feed subscriptions, their items and Web Push subscriptions.
-- Feeds are fetched by the `rss` Edge Function (supabase/functions/rss), which uses the
-- service role; the browser only reads / marks read / deletes through RLS (owner only, as 0002).

create table public.rss_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text not null,                            -- the feed itself (after discovery)
  title text not null default '',
  site_url text,
  notify boolean not null default true,         -- push new items
  etag text,
  last_modified text,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);

create table public.rss_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  feed_id uuid not null references public.rss_feeds (id) on delete cascade,
  guid text not null,
  title text not null default '',
  link text,
  summary text,                                 -- plain text, shortened
  image text,
  published_at timestamptz not null default now(),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (feed_id, guid)
);

create index rss_items_user_published_idx on public.rss_items (user_id, published_at desc);
create index rss_items_unread_idx on public.rss_items (feed_id) where read_at is null;

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- Unread count per feed (RLS of rss_items applies).
create view public.rss_unread_counts with (security_invoker = true) as
  select feed_id, count(*)::int as unread
  from public.rss_items
  where read_at is null
  group by feed_id;

alter table public.rss_feeds enable row level security;
alter table public.rss_items enable row level security;
alter table public.push_subscriptions enable row level security;

-- Owner only (same account as 0002). Inserts of feeds / items go through the Edge Function.
create policy "owner only: select" on public.rss_feeds
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
create policy "owner only: update" on public.rss_feeds
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
create policy "owner only: delete" on public.rss_feeds
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

create policy "owner only: select" on public.rss_items
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
create policy "owner only: update" on public.rss_items
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));

create policy "owner only: select" on public.push_subscriptions
  for select to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));
create policy "owner only: insert" on public.push_subscriptions
  for insert to authenticated
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
create policy "owner only: update" on public.push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()))
  with check ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
              and user_id = (select auth.uid()));
create policy "owner only: delete" on public.push_subscriptions
  for delete to authenticated
  using ((select auth.uid()) = '7daad197-1051-471b-86fd-d9087c6eb385'::uuid
         and user_id = (select auth.uid()));

-- Poll every 15 minutes. The function URL and the shared secret live in Vault:
--   select vault.create_secret('https://<project>.supabase.co/functions/v1/rss', 'rss_function_url');
--   select vault.create_secret('<random string>', 'rss_cron_secret');  -- = RSS_CRON_SECRET of the function
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'rss-poll',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'rss_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rss_cron_secret')
    ),
    body := '{"action":"poll"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
