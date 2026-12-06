"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_marks";
const EMPTY: ReadonlySet<string> = new Set();

/** Marks stored in Supabase (popn_marks). Only usable while signed in. */
export function useMarks() {
  const session = useSession();
  const userId = session?.user.id;
  // Remember whose marks these are, so a sign-out/switch never shows stale data.
  const [state, setState] = useState<{ userId: string; marks: Set<string> } | null>(null);
  const marked = state && state.userId === userId ? state.marks : EMPTY;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("chart_id")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setState({ userId, marks: new Set(data.map((r) => r.chart_id as string)) });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const toggle = useCallback(
    async (chartId: string) => {
      if (!supabase || !userId) return;
      const wasMarked = marked.has(chartId);
      const apply = (on: boolean) =>
        setState((prev) => {
          const next = new Set(prev?.userId === userId ? prev.marks : []);
          if (on) next.add(chartId);
          else next.delete(chartId);
          return { userId, marks: next };
        });

      apply(!wasMarked); // optimistic
      const { error } = wasMarked
        ? await supabase.from(TABLE).delete().eq("chart_id", chartId)
        : await supabase.from(TABLE).insert({ chart_id: chartId });
      if (error) {
        apply(wasMarked); // revert
        setError(error.message);
      } else {
        setError(null);
      }
    },
    [marked, userId],
  );

  return {
    /** undefined while the session is loading */
    signedIn: session === undefined ? undefined : !!session,
    marked,
    /** true while signed in but this user's marks are not fetched yet */
    loading: !!userId && state?.userId !== userId && !error,
    toggle,
    error,
  };
}
