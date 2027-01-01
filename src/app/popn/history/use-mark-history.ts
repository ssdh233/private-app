"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_mark_history";
/** Entries loaded per step. */
const PAGE = 200;

export type MarkHistoryEntry = {
  id: number;
  chart_id: string;
  /** true = was marked, false = was unmarked */
  marked: boolean;
  created_at: string;
};

/**
 * The marks and unmarks, newest first; only those from `since` (ms) on unless it is null.
 * Written by a trigger on popn_marks (0035), so nothing here or in useMarks adds entries.
 */
export function useMarkHistory(since: number | null) {
  const session = useSession();
  const userId = session?.user.id;
  const [pages, setPages] = useState(1);
  const [loaded, setLoaded] = useState<{
    userId: string;
    since: number | null;
    entries: MarkHistoryEntry[];
    hasMore: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    let cancelled = false;
    const load = async () => {
      const entries: MarkHistoryEntry[] = [];
      let hasMore = true;
      for (let page = 0; page < pages && hasMore; page++) {
        let query = client.from(TABLE).select("id, chart_id, marked, created_at");
        if (since !== null) query = query.gte("created_at", new Date(since).toISOString());
        const { data, error } = await query
          .order("id", { ascending: false })
          .range(page * PAGE, (page + 1) * PAGE - 1);
        if (cancelled) return;
        if (error) return setError(error.message);
        entries.push(...(data as MarkHistoryEntry[]));
        hasMore = data.length === PAGE;
      }
      setError(null);
      setLoaded({ userId, since, entries, hasMore });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId, since, pages]);

  const mine = loaded && loaded.userId === userId && loaded.since === since ? loaded : null;
  return {
    signedOut: session === null,
    /** null while loading */
    entries: mine?.entries ?? null,
    hasMore: !!mine?.hasMore,
    more: () => setPages((n) => n + 1),
    error,
  };
}
