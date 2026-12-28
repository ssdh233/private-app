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

Reads screenshots of the result screen or of 自己ベスト on the 選曲 screen (PC version) entirely in the browser: numbers and icons by comparing
with samples (`src/app/taiko/samples.json`, made by `scripts/taiko-samples.mjs`), the title with Tesseract OCR.
BPM and ★ come from `src/app/taiko/songs.json` and `pass-songs.json` (subscription songs), made by hand with `scripts/taiko-songs.mjs` from saved wiki tables.
The Edge Function `supabase/functions/taiko` puts the shrunk picture in Google Drive (folder 太鼓の達人) and the
values in `taiko_records`. One-time setup:

1. Run `supabase/migrations/0027_taiko.sql`, `0028_taiko_genre_level.sql`, `0029_taiko_read_title.sql`, `0030_taiko_play_minutes.sql`,
   `0031_taiko_play_times.sql`, `0032_taiko_play_day.sql` and `0033_taiko_cleared.sql`.
2. Google Cloud, in the project of the OAuth client used by the Supabase Google login: enable the Google Drive API;
   on the OAuth consent screen, publish the app ("In production"; in "Testing" the connection ends after 7 days).
3. Secrets, from that same OAuth client: `npx supabase secrets set GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… --project-ref <ref>`
4. Deploy: `npx supabase functions deploy taiko --no-verify-jwt --project-ref <ref>`
5. /taiko → paste a screenshot (or 追加) → Google Drive と連携.

## Notes

- `output: "export"` → no server features (Server Actions, route handlers with dynamic data, proxy).
- Private data must live behind backend auth (e.g. Supabase RLS); the static site itself is public.
- Bump `CACHE` in `public/sw.js` if cached assets ever get stuck.
