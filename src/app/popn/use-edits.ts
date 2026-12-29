"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";

const TABLE = "popn_chart_edits";
const READINGS_TABLE = "popn_genre_readings";

/** What the edit dialog saves for one chart. */
export type ChartEdit = {
  /** Hand-entered real BPM; null = use the computed one. */
  realBpm: number | null;
  /** True = the real BPM cannot be measured ("???"); realBpm is then null. */
  bpmUnknown: boolean;
  tags: string[];
  /** Free text; "" = none. */
  memo: string;
  /** Corrected genre reading (hiragana), shared by every chart of the genre; null = auto. */
  reading: string | null;
};

/** A stored edit; updatedAt is when it was last saved (ISO time). */
type StoredEdit = Omit<ChartEdit, "reading"> & { updatedAt: string };

const EMPTY_EDITS: ReadonlyMap<string, StoredEdit> = new Map();
const EMPTY_READINGS: ReadonlyMap<string, string> = new Map();

/** Rows per request: the Supabase API returns at most 1000. */
const PAGE = 1000;

/** Every stored chart edit, read page by page. */
async function fetchEdits(client: NonNullable<typeof supabase>) {
  const rows = [];
  for (;;) {
    const { data, error } = await client
      .from(TABLE)
      .select("chart_id, real_bpm, bpm_unknown, tags, memo, updated_at")
      .order("chart_id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < PAGE) return { data: rows, error: null };
  }
}

/**
 * Per-chart edits (real BPM override, tags, memo) and per-genre reading corrections,
 * stored in Supabase. Only while signed in.
 */
export function useEdits() {
  const session = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<{
    userId: string;
    edits: Map<string, StoredEdit>;
    /** genre name (title when no genre) -> corrected reading */
    readings: Map<string, string>;
  } | null>(null);
  const mine = state && state.userId === userId ? state : null;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    Promise.all([
      fetchEdits(supabase),
      supabase.from(READINGS_TABLE).select("genre, reading"),
    ]).then(([edits, readings]) => {
      if (cancelled) return;
      const err = edits.error ?? readings.error;
      if (err) setError(err.message);
      else
        setState({
          userId,
          edits: new Map(
            (edits.data ?? []).map((r) => [
              r.chart_id as string,
              {
                realBpm: r.real_bpm as number | null,
                bpmUnknown: (r.bpm_unknown as boolean) ?? false,
                tags: (r.tags as string[]) ?? [],
                memo: r.memo as string,
                updatedAt: r.updated_at as string,
              },
            ]),
          ),
          readings: new Map((readings.data ?? []).map((r) => [r.genre as string, r.reading as string])),
        });
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  /**
   * Saves (or clears, when empty) one chart's edit, and the reading of its genre
   * (`genre`: genre name, or title when it has none). Resolves to an error message or null.
   */
  const save = useCallback(
    async (chartId: string, genre: string, edit: ChartEdit): Promise<string | null> => {
      if (!supabase || !userId) return "ログインしていません";
      const now = new Date().toISOString();
      const empty =
        edit.realBpm === null && !edit.bpmUnknown && edit.tags.length === 0 && edit.memo === "";
      const { error } = empty
        ? await supabase.from(TABLE).delete().eq("chart_id", chartId)
        : await supabase.from(TABLE).upsert({
            user_id: userId,
            chart_id: chartId,
            real_bpm: edit.realBpm,
            bpm_unknown: edit.bpmUnknown,
            tags: edit.tags,
            memo: edit.memo,
            updated_at: now,
          });
      if (error) return error.message;
      const { error: readingError } =
        edit.reading === null
          ? await supabase.from(READINGS_TABLE).delete().eq("genre", genre)
          : await supabase
              .from(READINGS_TABLE)
              .upsert({ user_id: userId, genre, reading: edit.reading, updated_at: now });
      setState((prev) => {
        const base = prev?.userId === userId ? prev : null;
        const edits = new Map(base?.edits);
        if (empty) edits.delete(chartId);
        else
          edits.set(chartId, {
            realBpm: edit.realBpm,
            bpmUnknown: edit.bpmUnknown,
            tags: edit.tags,
            memo: edit.memo,
            updatedAt: now,
          });
        const readings = new Map(base?.readings);
        if (!readingError) {
          if (edit.reading === null) readings.delete(genre);
          else readings.set(genre, edit.reading);
        }
        return { userId, edits, readings };
      });
      return readingError ? readingError.message : null;
    },
    [userId],
  );

  return {
    edits: mine?.edits ?? EMPTY_EDITS,
    readings: mine?.readings ?? EMPTY_READINGS,
    /** true while signed in but this user's edits are not fetched yet */
    loading: !!userId && !mine && !error,
    save,
    error,
  };
}
