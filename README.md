# ssdh233-private

Next.js (static export) + PWA, deployed to GitHub Pages.

## Dev

```bash
npm run dev          # http://localhost:3000 (service worker is disabled in dev)
npm run build        # outputs ./out
npx serve out        # test the production build / PWA locally
npm run icons        # regenerate PNG icons from public/icon.svg
```

## Deploy

1. Push to GitHub (`main` branch).
2. Repo Settings → Pages → Source: **GitHub Actions**.
3. `.github/workflows/deploy.yml` builds and deploys on every push to `main`.
   The base path (`/<repo>`) is set automatically from `actions/configure-pages`.

## /rss (RSS reader + Web Push)

Feeds are fetched and pushed by the Supabase Edge Function `supabase/functions/rss`,
called every 15 min by pg_cron (set up in `0016_rss.sql`). One-time setup:

1. Run `supabase/migrations/0016_rss.sql` in the SQL Editor (enable `pg_cron` / `pg_net` first if it complains).
2. Deploy the function (JWT check off, the function checks the owner itself):
   `npx supabase functions deploy rss --no-verify-jwt --project-ref <ref>`
3. Secrets: `npx supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… RSS_CRON_SECRET=…`
   (VAPID keys: `npx web-push generate-vapid-keys`).
4. Vault (SQL Editor), for the cron job:
   `select vault.create_secret('https://<ref>.supabase.co/functions/v1/rss', 'rss_function_url');`
   `select vault.create_secret('<RSS_CRON_SECRET>', 'rss_cron_secret');`
5. On the phone: add the site to the home screen, open it from there → /rss/feeds → 通知をオンにする.

## /taiko (Taiko no Tatsujin results)

A photo of the result screen is shrunk in the browser and read by Claude in the Supabase Edge Function
`supabase/functions/taiko`. Trial stage: nothing is saved yet. One-time setup:

1. Secret (an API key from https://platform.claude.com): `npx supabase secrets set ANTHROPIC_API_KEY=… --project-ref <ref>`
2. Deploy (JWT check off, the function checks the owner itself):
   `npx supabase functions deploy taiko --no-verify-jwt --project-ref <ref>`

## Notes

- `output: "export"` → no server features (Server Actions, route handlers with dynamic data, proxy).
- Private data must live behind backend auth (e.g. Supabase RLS); the static site itself is public.
- Bump `CACHE` in `public/sw.js` if cached assets ever get stuck.
