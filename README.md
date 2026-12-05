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

## Notes

- `output: "export"` → no server features (Server Actions, route handlers with dynamic data, proxy).
- Private data must live behind backend auth (e.g. Supabase RLS); the static site itself is public.
- Bump `CACHE` in `public/sw.js` if cached assets ever get stuck.
