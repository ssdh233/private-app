"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { withBasePath } from "@/lib/base-path";
import { type ChartEdit, useEdits } from "./use-edits";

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
  /** Auto (kuromoji) hiragana reading of the genre (title when no genre), for sorting. */
  reading: string;
};

/** A chart with the user's edits applied. */
export type Song = RawSong & {
  /** Real BPM computed from the BPM text (before any hand-entered override). */
  autoRealBpm: number;
  /** True when realBpm is a hand-entered override, or the BPM is marked "???". */
  bpmEdited: boolean;
  /** True when the real BPM cannot be measured (shown as "???"; realBpm keeps the auto value). */
  bpmUnknown: boolean;
  tags: string[];
  /** The tags that are ON (S乱 cleared / クルパ done). */
  doneTags: string[];
  /** Free text; "" = none. */
  memo: string;
  /** Reading before any hand-entered correction. */
  autoReading: string;
  /** True when reading is a hand-entered correction. */
  readingEdited: boolean;
};

/** Genre name used as the sort / reading key: the title for charts without a genre. */
export const sortName = (s: Pick<RawSong, "genre" | "title">) => s.genre || s.title;

const collator = new Intl.Collator("ja");
const KANA_START = /^[ぁ-ゟ]/;
/** Collator order, except "-" sorts after every other character (J-… after JV…). */
function compareReading(a: string, b: string): number {
  const ia = a.indexOf("-");
  const ib = b.indexOf("-");
  if (ia < 0 && ib < 0) return collator.compare(a, b);
  const k = ia < 0 ? ib : ib < 0 ? ia : Math.min(ia, ib);
  const head = collator.compare(a.slice(0, k), b.slice(0, k));
  if (head) return head;
  const da = a[k] === "-";
  const db = b[k] === "-";
  if (da && db) return compareReading(a.slice(k + 1), b.slice(k + 1));
  return da ? 1 : db ? -1 : collator.compare(a, b);
}
/**
 * Level (high first), then あいうえお順 by reading: kana first, then latin/digits/symbols,
 * with "-" after every other character. Same order as compareGenre in scripts/fetch-popn.mjs.
 */
function compareSongs(a: Song, b: Song) {
  const ga = KANA_START.test(a.reading) ? 0 : 1;
  const gb = KANA_START.test(b.reading) ? 0 : 1;
  return (
    b.level - a.level ||
    ga - gb ||
    compareReading(a.reading, b.reading) ||
    collator.compare(sortName(a), sortName(b))
  );
}

/**
 * Loads public/data/popn.json (all charts) and applies the signed-in user's edits
 * (real BPM override, tags, memo, genre readings; sorted by the corrected readings).
 * songs is null until both are ready.
 */
export function useSongs() {
  const [raw, setRaw] = useState<RawSong[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { edits, readings, loading, save, toggleTag, tagError, error: editError } = useEdits();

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
          bpmEdited: e?.realBpm != null || !!e?.bpmUnknown,
          bpmUnknown: !!e?.bpmUnknown,
          tags: e?.tags ?? [],
          doneTags: e?.doneTags ?? [],
          memo: e?.memo ?? "",
          reading: readings.get(sortName(s)) ?? s.reading,
          autoReading: s.reading,
          readingEdited: readings.has(sortName(s)),
        };
      }) ?? null,
    [raw, edits, readings],
  );
  // The JSON is already in auto-reading order: re-sort only when corrections exist.
  const sorted = useMemo(
    () => (songs && readings.size > 0 ? [...songs].sort(compareSongs) : songs),
    [songs, readings],
  );

  const saveEdit = useCallback(
    (chartId: string, edit: ChartEdit) => {
      const song = raw?.find((s) => s.chartId === chartId);
      if (!song) return Promise.resolve("譜面が見つかりません");
      return save(chartId, sortName(song), edit);
    },
    [raw, save],
  );

  // Every tag in use, most recently edited first (latest save of a chart carrying it),
  // then most used (for suggestions).
  const allTags = useMemo(() => {
    const stat = new Map<string, { count: number; last: number }>();
    for (const e of edits.values()) {
      const at = Date.parse(e.updatedAt) || 0;
      for (const t of e.tags) {
        const s = stat.get(t);
        if (!s) stat.set(t, { count: 1, last: at });
        else {
          s.count++;
          s.last = Math.max(s.last, at);
        }
      }
    }
    return [...stat.entries()]
      .sort(([, a], [, b]) => b.last - a.last || b.count - a.count)
      .map(([t]) => t);
  }, [edits]);

  return {
    songs: loading ? null : sorted,
    error,
    allTags,
    saveEdit,
    toggleTag,
    tagError,
    editError,
  };
}
