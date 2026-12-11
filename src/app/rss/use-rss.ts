"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

export type Feed = {
  id: string;
  url: string;
  title: string;
  siteUrl: string | null;
  notify: boolean;
  lastFetchedAt: string | null;
  lastError: string | null;
  unread: number;
};

export type Item = {
  id: string;
  feedId: string;
  title: string;
  link: string | null;
  summary: string | null;
  image: string | null;
  publishedAt: string;
  read: boolean;
};

type FeedRow = {
  id: string;
  url: string;
  title: string;
  site_url: string | null;
  notify: boolean;
  last_fetched_at: string | null;
  last_error: string | null;
};

type ItemRow = {
  id: string;
  feed_id: string;
  title: string;
  link: string | null;
  summary: string | null;
  image: string | null;
  published_at: string;
  read_at: string | null;
};

const fromItem = (r: ItemRow): Item => ({
  id: r.id,
  feedId: r.feed_id,
  title: r.title,
  link: r.link,
  summary: r.summary,
  image: r.image,
  publishedAt: r.published_at,
  read: r.read_at !== null,
});

const PAGE = 50;

/** Calls the `rss` Edge Function; throws with its error message. */
export async function callRss<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase が設定されていません");
  const { data, error } = await supabase.functions.invoke("rss", { body });
  if (error) {
    let message = error.message;
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.error) message = j.error;
    } catch {}
    throw new Error(message);
  }
  return data as T;
}

/** Shows the total unread count on the home screen icon (where supported). */
function setBadge(n: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {});
}

/** Reload when the app comes back to the foreground (e.g. opened from a notification). */
function useOnVisible(fn: () => void) {
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && fn();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [fn]);
}

/** Subscribed feeds with their unread counts. */
export function useFeeds() {
  const session = useSession();
  const userId = session?.user.id;
  const [feeds, setFeeds] = useState<{ userId: string; list: Feed[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    const [f, c] = await Promise.all([
      supabase.from("rss_feeds").select("*").order("title"),
      supabase.from("rss_unread_counts").select("*"),
    ]);
    if (f.error || c.error) return setError((f.error ?? c.error)!.message);
    const counts = new Map((c.data as { feed_id: string; unread: number }[]).map((r) => [r.feed_id, r.unread]));
    const list = (f.data as FeedRow[]).map(
      (r): Feed => ({
        id: r.id,
        url: r.url,
        title: r.title || r.url,
        siteUrl: r.site_url,
        notify: r.notify,
        lastFetchedAt: r.last_fetched_at,
        lastError: r.last_error,
        unread: counts.get(r.id) ?? 0,
      }),
    );
    setError(null);
    setFeeds({ userId, list });
    setBadge(list.reduce((n, f) => n + f.unread, 0));
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on sign-in
    load();
  }, [load]);
  useOnVisible(load);

  const mine = feeds && feeds.userId === userId ? feeds.list : undefined;

  /** Shifts a feed's unread count by delta (after marking items). */
  const adjustUnread = useCallback((deltas: Map<string, number>) => {
    setFeeds((prev) => {
      if (!prev) return prev;
      const list = prev.list.map((f) => ({ ...f, unread: Math.max(0, f.unread + (deltas.get(f.id) ?? 0)) }));
      setBadge(list.reduce((n, f) => n + f.unread, 0));
      return { ...prev, list };
    });
  }, []);

  const add = useCallback(
    async (url: string) => {
      await callRss<{ added: number }>({ action: "add", url });
      await load();
    },
    [load],
  );

  const refresh = useCallback(
    async (feedId?: string) => {
      const r = await callRss<{ added: number }>({ action: "refresh", feedId });
      await load();
      return r.added;
    },
    [load],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!supabase) return;
      const { error } = await supabase.from("rss_feeds").delete().eq("id", id);
      if (error) throw new Error(error.message);
      await load();
    },
    [load],
  );

  const setNotify = useCallback(async (id: string, notify: boolean) => {
    if (!supabase) return;
    setFeeds((prev) => prev && { ...prev, list: prev.list.map((f) => (f.id === id ? { ...f, notify } : f)) });
    const { error } = await supabase.from("rss_feeds").update({ notify }).eq("id", id);
    if (error) setError(error.message);
  }, []);

  return {
    feeds: mine,
    signedOut: session === null,
    loading: session === undefined || (!!userId && !mine && !error),
    error,
    reload: load,
    adjustUnread,
    add,
    refresh,
    remove,
    setNotify,
  };
}

/** Items newest first, paged; feedId null = every feed. */
export function useItems(
  userId: string | undefined,
  feedId: string | null,
  unreadOnly: boolean,
  adjustUnread: (deltas: Map<string, number>) => void,
) {
  const key = `${userId}|${feedId}|${unreadOnly}`;
  const [state, setState] = useState<{ key: string; items: Item[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = state?.key === key ? state : null;

  const fetchPage = useCallback(
    async (from: number) => {
      if (!supabase || !userId) return null;
      let q = supabase
        .from("rss_items")
        .select("id, feed_id, title, link, summary, image, published_at, read_at")
        .order("published_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1);
      if (feedId) q = q.eq("feed_id", feedId);
      if (unreadOnly) q = q.is("read_at", null);
      const { data, error } = await q;
      if (error) {
        setError(error.message);
        return null;
      }
      setError(null);
      return (data as ItemRow[]).map(fromItem);
    },
    [userId, feedId, unreadOnly],
  );

  const load = useCallback(async () => {
    const items = await fetchPage(0);
    if (items) setState({ key, items, hasMore: items.length === PAGE });
  }, [fetchPage, key]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the filter changes
    load();
  }, [load]);
  useOnVisible(load);

  const more = useCallback(async () => {
    if (!mine) return;
    const next = await fetchPage(mine.items.length);
    if (!next) return;
    setState((prev) => {
      if (prev?.key !== key) return prev;
      const seen = new Set(prev.items.map((i) => i.id));
      return { key, items: [...prev.items, ...next.filter((i) => !seen.has(i.id))], hasMore: next.length === PAGE };
    });
  }, [mine, fetchPage, key]);

  const markRead = useCallback(
    async (item: Item, read: boolean) => {
      if (!supabase || item.read === read) return;
      setState((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === item.id ? { ...i, read } : i)) });
      adjustUnread(new Map([[item.feedId, read ? -1 : 1]]));
      const { error } = await supabase
        .from("rss_items")
        .update({ read_at: read ? new Date().toISOString() : null })
        .eq("id", item.id);
      if (error) setError(error.message);
    },
    [adjustUnread],
  );

  /** Marks every unread item (of the selected feed) read, not only the loaded ones. */
  const markAllRead = useCallback(async () => {
    if (!supabase) return;
    let q = supabase.from("rss_items").update({ read_at: new Date().toISOString() }).is("read_at", null);
    if (feedId) q = q.eq("feed_id", feedId);
    const { data, error } = await q.select("feed_id");
    if (error) return setError(error.message);
    const deltas = new Map<string, number>();
    for (const r of data as { feed_id: string }[]) deltas.set(r.feed_id, (deltas.get(r.feed_id) ?? 0) - 1);
    adjustUnread(deltas);
    setState((prev) => prev && { ...prev, items: prev.items.map((i) => ({ ...i, read: true })) });
  }, [feedId, adjustUnread]);

  return {
    items: mine?.items,
    hasMore: mine?.hasMore ?? false,
    error,
    reload: load,
    more,
    markRead,
    markAllRead,
  };
}
