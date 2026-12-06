"use client";

import { useEffect, useMemo, useState } from "react";
import { withBasePath } from "@/lib/base-path";
import { useEdits } from "./use-edits";

/** One chart as stored in public/data/popn.json. */
type RawSong = {
  chartId: string;
  genre: string;
  title: string;
  bpm: string;
  realBpm: number;
  level: number;
  /** E (Easy) / N (Normal) / H (Hyper) / EX */
  difficulty: "E" | "N" | "H" | "EX";
};

/** A chart with the user's edits applied. */
export type Song = RawSong & {
  /** Real BPM computed from the BPM text (before any hand-entered override). */
  autoRealBpm: number;
  /** True when realBpm is a hand-entered override. */
  bpmEdited: boolean;
  tags: string[];
};

/**
 * Loads public/data/popn.json (all charts) and applies the signed-in user's edits
 * (real BPM override, tags). songs is null until both are ready.
 */
export function useSongs() {
  const [raw, setRaw] = useState<RawSong[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { edits, loading, save, error: editError } = useEdits();

  useEffect(() => {
    fetch(withBasePath("/data/popn.json"))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<RawSong[]>;
      })
      .then(setRaw)
      .catch((e: Error) => setError(e.message));
  }, []);

  const songs = useMemo(
    () =>
      raw?.map((s): Song => {
        const e = edits.get(s.chartId);
        return {
          ...s,
          realBpm: e?.realBpm ?? s.realBpm,
          autoRealBpm: s.realBpm,
          bpmEdited: e?.realBpm != null,
          tags: e?.tags ?? [],
        };
      }) ?? null,
    [raw, edits],
  );

  // Every tag in use, most used first (for suggestions).
  const allTags = useMemo(() => {
    const count = new Map<string, number>();
    for (const e of edits.values()) for (const t of e.tags) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [edits]);

  return {
    songs: loading ? null : songs,
    error,
    allTags,
    saveEdit: save,
    editError,
  };
}
