"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useEditor } from "../edit-dialog";
import { bpmBinLabel, bpmBinRange, songBin } from "../bpm-bin";
import { SongRow } from "../song-row";
import type { ChartEdit } from "../use-edits";
import { useMarks } from "../use-marks";
import { type Song, useSongs } from "../use-songs";

const binOf = (s: Song) => songBin(s);

/** How many charts to pick per level group; levels not listed (45 and below) share LOW_COUNT. */
const COUNTS: ReadonlyMap<number, number> = new Map([
  [50, 1],
  [49, 2],
  [48, 3],
  [47, 3],
  [46, 2],
]);
const LOW_MAX = 45;
const LOW_COUNT = 5;

/** Up to n distinct random items of list. */
function sample<T>(list: T[], n: number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export function PickView() {
  const { songs, error, allTags, saveEdit } = useSongs();
  if (error) return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {error}</p>;
  if (!songs) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  return <Pick songs={songs} allTags={allTags} saveEdit={saveEdit} />;
}

function Pick({
  songs,
  allTags,
  saveEdit,
}: {
  songs: Song[];
  allTags: string[];
  saveEdit: (chartId: string, edit: ChartEdit) => Promise<string | null>;
}) {
  const { signedIn, marked, loading, toggle: toggleMark, error: markError } = useMarks();
  const editor = useEditor(songs, allTags, saveEdit);
  // Marked charts only (any difficulty).
  const pool = useMemo(() => songs.filter((s) => marked.has(s.chartId)), [songs, marked]);
  const bins = useMemo(() => [...new Set(pool.map(binOf))].sort((a, b) => a - b), [pool]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // Picked chart ids; rows are looked up in songs so they reflect edits.
  const [pickedIds, setPickedIds] = useState<string[] | null>(null);
  const byId = useMemo(() => new Map(songs.map((s) => [s.chartId, s])), [songs]);
  const picked = pickedIds?.map((id) => byId.get(id)!) ?? null;

  const toggleBin = (bin: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(bin)) next.delete(bin);
      else next.add(bin);
      return next;
    });

  // Random charts from the selected BPM bins: COUNTS per level (Lv50: 1, 49: 2, 48: 3,
  // 47: 3, 46: 2) and LOW_COUNT across Lv45 and below. Fewer when a group runs short.
  // Highest level first.
  const pick = () => {
    const groups = new Map<number, Song[]>(); // level, or LOW_MAX for 45 and below
    for (const s of pool) {
      if (!selected.has(binOf(s))) continue;
      const key = s.level <= LOW_MAX ? LOW_MAX : s.level;
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    setPickedIds(
      [...groups.entries()]
        .flatMap(([key, list]) => sample(list, key <= LOW_MAX ? LOW_COUNT : (COUNTS.get(key) ?? 0)))
        .sort((a, b) => b.level - a.level)
        .map((s) => s.chartId),
    );
  };

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 font-mono text-sm transition-colors ${
      active
        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    }`;

  if (signedIn === false)
    return (
      <p className="text-sm text-neutral-500">
        <Link href="/login" className="underline underline-offset-4">
          ログイン
        </Link>
        するとマークした譜面から選曲できます
      </p>
    );
  if (signedIn === undefined || loading)
    return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (bins.length === 0)
    return <p className="text-sm text-neutral-500">マークした譜面がありません</p>;

  return (
    <>
      <div className="mb-4">
        <p className="mb-2 text-sm">BPM（複数選択可）</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="BPM">
          {bins.map((bin) => (
            <button
              key={bin}
              type="button"
              className={chip(selected.has(bin))}
              aria-pressed={selected.has(bin)}
              title={`BPM ${bpmBinRange(bin)}`}
              onClick={() => toggleBin(bin)}
            >
              {bpmBinLabel(bin)}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={selected.size === 0}
        onClick={pick}
        className="mb-6 rounded-md bg-[#257de0] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40 dark:bg-[#338ced]"
      >
        選曲
      </button>

      {picked && (
        <section>
          <h2 className="text-base font-semibold">選曲結果（マーク済み譜面）</h2>
          <p className="mb-2 text-sm text-neutral-500">{picked.length} 曲</p>
          {markError && <p className="mb-2 text-sm text-red-600">保存に失敗しました: {markError}</p>}
          {picked.length === 0 ? (
            <p className="text-sm text-neutral-500">該当する譜面がありません</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {picked.map((s) => (
                <SongRow
                  key={s.chartId}
                  song={s}
                  marked={marked.has(s.chartId)}
                  canMark={!!signedIn}
                  onToggle={toggleMark}
                  onEdit={signedIn ? editor.open : undefined}
                />
              ))}
            </ul>
          )}
        </section>
      )}
      {editor.dialog}
    </>
  );
}
