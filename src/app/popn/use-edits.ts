"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_chart_edits";

export type ChartEdit = {
  /** Hand-entered real BPM; null = use the computed one. */
  realBpm: number | null;
  tags: string[];
};

const EMPTY: ReadonlyMap<string, ChartEdit> = new Map();

/** Per-chart edits (real BPM override, tags) stored in Supabase. Only while signed in. */
export function useEdits() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{ userId: string; edits: Map<string, ChartEdit> } | null>(
    null,
  );
  const edits = state && state.userId === userId ? state.edits : EMPTY;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("chart_id, real_bpm, tags")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else
          setState({
            userId,
            edits: new Map(
              data.map((r) => [
                r.chart_id as string,
                { realBpm: r.real_bpm as number | null, tags: (r.tags as string[]) ?? [] },
              ]),
            ),
          });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /** Saves (or clears, when empty) one chart's edit. Resolves to an error message or null. */
  const save = useCallback(
    async (chartId: string, edit: ChartEdit): Promise<string | null> => {
      if (!supabase || !userId) return "ログインしていません";
      const empty = edit.realBpm === null && edit.tags.length === 0;
      const { error } = empty
        ? await supabase.from(TABLE).delete().eq("chart_id", chartId)
        : await supabase.from(TABLE).upsert({
            user_id: userId,
            chart_id: chartId,
            real_bpm: edit.realBpm,
            tags: edit.tags,
            updated_at: new Date().toISOString(),
          });
      if (error) return error.message;
      setState((prev) => {
        const next = new Map(prev?.userId === userId ? prev.edits : []);
        if (empty) next.delete(chartId);
        else next.set(chartId, edit);
        return { userId, edits: next };
      });
      return null;
    },
    [userId],
  );

  return {
    edits,
    /** true while signed in but this user's edits are not fetched yet */
    loading: !!userId && state?.userId !== userId && !error,
    save,
    error,
  };
}
