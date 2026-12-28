"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { loadMore, NO_PAGES, pageGroups, type Pages, type Source } from "./record-pages";
import { COLUMNS, reloads, type TaikoRecord } from "./use-taiko";

/** Songs shown at first, and added each time. */
const PAGE = 50;
/** Titles in one request: they are part of its address, which must not get too long. */
const TITLES = 25;

function sourceOf(db: NonNullable<typeof supabase>): Source {
  return {
    newest: async (from, count) => {
      const { data, error } = await db
        .from("taiko_records")
        .select(COLUMNS)
        .order("played_at", { ascending: false })
        .order("id") // many have the same time: without this they could change places between requests
        .range(from, from + count - 1);
      if (error) throw new Error(error.message);
      return data as TaikoRecord[];
    },
    withTitles: async (titles) => {
      const parts = Array.from({ length: Math.ceil(titles.length / TITLES) }, (_, i) =>
        titles.slice(i * TITLES, (i + 1) * TITLES),
      );
      const results = await Promise.all(
        parts.map(async (part) => {
          const list = part.map((t) => `"${t.replace(/["\\]/g, "\\$&")}"`).join(",");
          const { data, error } = await db.from("taiko_records").select(COLUMNS).filter("title", "in", `(${list})`);
          if (error) throw new Error(error.message);
          return data as TaikoRecord[];
        }),
      );
      return results.flat();
    },
  };
}

/** The saved results by song, the song played last first, loaded a page at a time. */
export function useRecordPages() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; pages: Pages } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The pages as of the last load, also before the next render. */
  const latest = useRef<Pages>(NO_PAGES);
  /** Only the load started last counts: a reload replaces a page that is still loading. */
  const turn = useRef(0);
  const loading = useRef(false);

  const load = useCallback(
    async (from: Pages, count: number) => {
      if (!supabase || !userId) return;
      const mine = ++turn.current;
      loading.current = true;
      try {
        const pages = await loadMore(from, count, sourceOf(supabase));
        if (mine !== turn.current) return;
        latest.current = pages;
        setState({ userId, pages });
        setError(null);
      } catch (e) {
        if (mine === turn.current) setError((e as Error).message);
      } finally {
        if (mine === turn.current) loading.current = false;
      }
    },
    [userId],
  );

  /** From the start again, as many songs as are shown now. */
  const reload = useCallback(() => load(NO_PAGES, Math.max(PAGE, latest.current.charts.size)), [load]);
  const more = useCallback(() => {
    if (!loading.current && !latest.current.done) load(latest.current, PAGE);
  }, [load]);

  useEffect(() => {
    latest.current = NO_PAGES;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on sign-in
    reload();
    reloads.add(reload);
    return () => void reloads.delete(reload);
  }, [reload]);

  const pages = state && state.userId === userId ? state.pages : undefined;
  return {
    signedOut: session === null,
    /** The results of each song, best first; undefined = not loaded yet. */
    groups: useMemo(() => pages && pageGroups(pages), [pages]),
    hasMore: !!pages && !pages.done,
    error,
    reload,
    more,
  };
}
