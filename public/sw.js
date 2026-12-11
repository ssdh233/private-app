// Minimal offline-capable service worker.
// - Navigations and data files (<scope>data/...): network first, fall back to cache.
// - Static assets (/_next/static, icons, etc.): cache first.
// - Cross-origin requests (e.g. Supabase API) are never touched.
const CACHE = "app-cache-v2";
const scope = new URL(self.registration.scope).pathname; // e.g. "/repo/"

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(scope)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate" || url.pathname.startsWith(`${scope}data/`)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(async () => (await caches.match(req)) ?? (await caches.match(scope))),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ??
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// ---- Web Push (/rss). Payload: { title, body, url, tag, badge } from supabase/functions/rss ----
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  const shown = self.registration.showNotification(d.title || "RSS", {
    body: d.body || "",
    tag: d.tag || undefined,
    icon: `${scope}icon-192x192.png`,
    badge: `${scope}icon-192x192.png`,
    data: { url: d.url || `${scope}rss/` },
  });
  const badge =
    typeof d.badge === "number" && self.navigator.setAppBadge
      ? (d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {})
      : null;
  event.waitUntil(Promise.all([shown, badge]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Always into the app: an article opened from here would land in the in-app web view,
  // while a tap in the list opens it in the browser (src/app/rss/open-external.ts).
  let url = new URL(event.notification.data?.url || `${scope}rss/`, self.location.origin).href;
  if (!url.startsWith(self.location.origin + scope)) url = new URL(`${scope}rss/`, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const win = wins[0];
      if (win) {
        await win.focus();
        return win.navigate(url).catch(() => {});
      }
      return self.clients.openWindow(url);
    })(),
  );
});
