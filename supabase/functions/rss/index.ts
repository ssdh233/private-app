// /rss backend: adds feeds, polls them and sends Web Push for new items.
//
// POST { action: "poll" }               header x-cron-secret: RSS_CRON_SECRET  (pg_cron, every 15 min)
// POST { action: "add", url }           signed in as the owner
// POST { action: "refresh", feedId? }   signed in as the owner (no push)
// POST { action: "vapid" }              signed in as the owner → { publicKey }
// POST { action: "test-push" }          signed in as the owner
//
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…), RSS_CRON_SECRET.
// Deploy with --no-verify-jwt: this function checks the caller itself.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { fetchFeed, type ParsedItem } from "./feed.ts";

const OWNER = "7daad197-1051-471b-86fd-d9087c6eb385";
/** Only items this recent are pushed (guards against a feed that re-issues old entries). */
const PUSH_MAX_AGE_MS = 3 * 24 * 3600 * 1000;
const CONCURRENCY = 6;

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Feed = {
  id: string;
  user_id: string;
  url: string;
  title: string;
  notify: boolean;
  etag: string | null;
  last_modified: string | null;
};
type NewItem = { id: string; feed_id: string; title: string; link: string | null; published_at: string };

const toRow = (feed: Pick<Feed, "id" | "user_id">, i: ParsedItem) => ({
  user_id: feed.user_id,
  feed_id: feed.id,
  guid: i.guid.slice(0, 2000),
  title: i.title.slice(0, 1000),
  link: i.link,
  summary: i.summary,
  image: i.image,
  published_at: i.publishedAt ?? new Date().toISOString(),
});

/** Stores the items not seen before; resolves to them. */
async function store(feed: Pick<Feed, "id" | "user_id">, items: ParsedItem[]): Promise<NewItem[]> {
  // Duplicate guids within one feed would fail the whole upsert.
  const rows = [...new Map(items.map((i) => [i.guid, toRow(feed, i)])).values()];
  if (!rows.length) return [];
  const { data, error } = await db
    .from("rss_items")
    .upsert(rows, { onConflict: "feed_id,guid", ignoreDuplicates: true })
    .select("id, feed_id, title, link, published_at");
  if (error) throw new Error(error.message);
  return data as NewItem[];
}

/** Fetches one feed and stores what is new. Errors are recorded on the feed, not thrown. */
async function update(feed: Feed): Promise<NewItem[]> {
  const now = new Date().toISOString();
  try {
    const r = await fetchFeed(feed.url, { etag: feed.etag, lastModified: feed.last_modified });
    if (r.status === "not-modified") {
      await db.from("rss_feeds").update({ last_fetched_at: now, last_error: null }).eq("id", feed.id);
      return [];
    }
    const added = await store(feed, r.feed.items);
    await db
      .from("rss_feeds")
      .update({
        title: feed.title || r.feed.title || feed.url,
        site_url: r.feed.siteUrl,
        etag: r.etag,
        last_modified: r.lastModified,
        last_fetched_at: now,
        last_error: null,
      })
      .eq("id", feed.id);
    return added;
  } catch (e) {
    await db
      .from("rss_feeds")
      .update({ last_fetched_at: now, last_error: String((e as Error).message ?? e).slice(0, 500) })
      .eq("id", feed.id);
    return [];
  }
}

async function updateAll(feeds: Feed[]): Promise<Map<Feed, NewItem[]>> {
  const out = new Map<Feed, NewItem[]>();
  const queue = [...feeds];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) out.set(f, await update(f));
    }),
  );
  return out;
}

// ---- push ----

let vapidReady = false;
function setupVapid() {
  if (vapidReady) return;
  if (!env("VAPID_PUBLIC_KEY") || !env("VAPID_PRIVATE_KEY")) throw new Error("VAPID keys are not set");
  webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:noreply@example.com", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
  vapidReady = true;
}

type Payload = { title: string; body: string; url: string; tag: string; badge?: number };

async function unreadCount(userId: string) {
  const { count } = await db
    .from("rss_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  return count ?? 0;
}

/** Sends to every subscription of the user; drops the ones that have expired. */
async function push(userId: string, payloads: Payload[]) {
  if (!payloads.length) return 0;
  setupVapid();
  const { data: subs } = await db
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);
  let sent = 0;
  for (const s of subs ?? []) {
    for (const p of payloads) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(p),
          { TTL: 24 * 3600, urgency: "normal" },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
          break;
        }
        console.error("push failed", code, (e as Error).message);
      }
    }
  }
  return sent;
}

/** One notification per feed: the item itself, or "N件" with the first titles. */
function notifications(results: Map<Feed, NewItem[]>, badge: number): Payload[] {
  const cutoff = Date.now() - PUSH_MAX_AGE_MS;
  const out: Payload[] = [];
  for (const [feed, items] of results) {
    if (!feed.notify) continue;
    const recent = items
      .filter((i) => Date.parse(i.published_at) >= cutoff)
      .sort((a, b) => b.published_at.localeCompare(a.published_at));
    if (!recent.length) continue;
    const name = feed.title || feed.url;
    out.push(
      recent.length === 1
        ? { title: name, body: recent[0].title, url: recent[0].link ?? "", tag: feed.id, badge }
        : {
            title: `${name}（${recent.length}件）`,
            body: recent.slice(0, 4).map((i) => `・${i.title}`).join("\n"),
            url: "",
            tag: feed.id,
            badge,
          },
    );
  }
  return out;
}

// ---- handlers ----

const FEED_COLUMNS = "id, user_id, url, title, notify, etag, last_modified";

async function poll() {
  const { data, error } = await db.from("rss_feeds").select(FEED_COLUMNS);
  if (error) throw new Error(error.message);
  const results = await updateAll(data as Feed[]);
  const byUser = new Map<string, Map<Feed, NewItem[]>>();
  for (const [f, items] of results) {
    if (!items.length) continue;
    if (!byUser.has(f.user_id)) byUser.set(f.user_id, new Map());
    byUser.get(f.user_id)!.set(f, items);
  }
  let added = 0;
  let sent = 0;
  for (const [userId, res] of byUser) {
    for (const items of res.values()) added += items.length;
    sent += await push(userId, notifications(res, await unreadCount(userId)));
  }
  return { feeds: results.size, added, sent };
}

async function add(userId: string, input: string) {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const r = await fetchFeed(url);
  if (r.status !== "ok") throw new Error("フィードを取得できませんでした");
  const { data: existing } = await db
    .from("rss_feeds")
    .select("id")
    .eq("user_id", userId)
    .eq("url", r.url)
    .maybeSingle();
  if (existing) throw new Error("すでに購読しています");
  const { data: feed, error } = await db
    .from("rss_feeds")
    .insert({
      user_id: userId,
      url: r.url,
      title: r.feed.title || r.url,
      site_url: r.feed.siteUrl,
      etag: r.etag,
      last_modified: r.lastModified,
      last_fetched_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  const added = await store(feed, r.feed.items);
  return { feed, added: added.length };
}

async function refresh(userId: string, feedId?: string) {
  let q = db.from("rss_feeds").select(FEED_COLUMNS).eq("user_id", userId);
  if (feedId) q = q.eq("id", feedId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const results = await updateAll(data as Feed[]);
  let added = 0;
  for (const items of results.values()) added += items.length;
  return { feeds: results.size, added };
}

/** The signed-in owner, or null. */
async function owner(req: Request): Promise<string | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data.user?.id === OWNER ? OWNER : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === "poll") {
      const secret = env("RSS_CRON_SECRET");
      if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "forbidden" }, 403);
      return json(await poll());
    }

    const userId = await owner(req);
    if (!userId) return json({ error: "ログインしていません" }, 401);

    switch (body.action) {
      case "add":
        if (typeof body.url !== "string" || !body.url.trim()) return json({ error: "URL がありません" }, 400);
        return json(await add(userId, body.url));
      case "refresh":
        return json(await refresh(userId, typeof body.feedId === "string" ? body.feedId : undefined));
      case "vapid":
        return json({ publicKey: env("VAPID_PUBLIC_KEY") });
      case "test-push": {
        const sent = await push(userId, [
          { title: "RSS", body: "テスト通知です", url: "", tag: "test", badge: await unreadCount(userId) },
        ]);
        return json({ sent });
      }
      default:
        return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
