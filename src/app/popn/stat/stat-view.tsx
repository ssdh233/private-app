"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useEditor } from "../edit-dialog";
import { bpmBinLabel, bpmBinRange, songBin } from "../bpm-bin";
import { SongRow } from "../song-row";
import type { ChartEdit } from "../use-edits";
import { useMarks } from "../use-marks";
import { type Song, useSongs } from "../use-songs";

const MARKED = "bg-[#257de0] dark:bg-[#338ced]";
const UNMARKED = "bg-neutral-200 dark:bg-neutral-700";

export function StatView() {
  const { songs, error, allTags, saveEdit, toggleTag, tagError } = useSongs();
  if (error) return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {error}</p>;
  if (!songs) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  return (
    <>
      {tagError && (
        <p className="mb-2 text-sm text-red-600">タグの保存に失敗しました: {tagError}</p>
      )}
      <Stat songs={songs} allTags={allTags} saveEdit={saveEdit} toggleTag={toggleTag} />
    </>
  );
}

type Row = { bin: number; marked: number; total: number };

function Stat({
  songs,
  allTags,
  saveEdit,
  toggleTag,
}: {
  songs: Song[];
  allTags: string[];
  saveEdit: (chartId: string, edit: ChartEdit) => Promise<string | null>;
  toggleTag: (chartId: string, tag: string) => void;
}) {
  const { signedIn, marked, toggle: toggleMark, error: markError } = useMarks();
  const editor = useEditor(songs, allTags, saveEdit);
  // EX charts only.
  const ex = useMemo(() => songs.filter((s) => s.difficulty === "EX"), [songs]);
  // Signed in: only levels that have at least one marked chart.
  const levels = useMemo(
    () =>
      [
        ...new Set(
          ex.filter((s) => signedIn !== true || marked.has(s.chartId)).map((s) => s.level),
        ),
      ].sort((a, b) => b - a),
    [ex, signedIn, marked],
  );
  // Empty = all BPM bins. Toggled by clicking a row of the BPM chart.
  const [selectedBins, setSelectedBins] = useState<Set<number>>(new Set());
  // Marked / total EX charts per level (in the selected BPM bins), for chip tooltips.
  const levelCounts = useMemo(() => {
    const m = new Map<number, { marked: number; total: number }>();
    for (const s of ex) {
      if (selectedBins.size > 0 && !selectedBins.has(songBin(s))) continue;
      const c = m.get(s.level) ?? { marked: 0, total: 0 };
      c.total += 1;
      if (marked.has(s.chartId)) c.marked += 1;
      m.set(s.level, c);
    }
    return m;
  }, [ex, marked, selectedBins]);
  // Empty = all levels.
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const rows = useMemo(() => {
    const byBin = new Map<number, Row>();
    for (const s of ex) {
      if (selected.size > 0 && !selected.has(s.level)) continue;
      const bin = songBin(s);
      const row = byBin.get(bin) ?? { bin, marked: 0, total: 0 };
      row.total += 1;
      if (marked.has(s.chartId)) row.marked += 1;
      byBin.set(bin, row);
    }
    return [...byBin.values()].sort((a, b) => a.bin - b.bin);
  }, [ex, selected, marked]);

  // Charts unmarked on this page stay listed (shown unmarked) so a misclick can be
  // undone right away. They drop out on reload / leaving the page.
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const toggleListed = (chartId: string) => {
    if (marked.has(chartId)) setKept((prev) => new Set(prev).add(chartId));
    toggleMark(chartId);
  };

  // Marked EX charts in the selected levels and BPM bins, listed below the chart.
  const listedSongs = useMemo(
    () =>
      ex.filter(
        (s) =>
          (marked.has(s.chartId) || kept.has(s.chartId)) &&
          (selected.size === 0 || selected.has(s.level)) &&
          (selectedBins.size === 0 || selectedBins.has(songBin(s))),
      ),
    [ex, marked, kept, selected, selectedBins],
  );
  const listedMarked = listedSongs.filter((s) => marked.has(s.chartId)).length;

  const max = Math.max(1, ...rows.map((r) => r.total));
  // Rows stay visible when BPM bins are selected (so they can be toggled back);
  // the summary counts only the selected ones.
  const summaryRows = selectedBins.size === 0 ? rows : rows.filter((r) => selectedBins.has(r.bin));
  const totalMarked = summaryRows.reduce((n, r) => n + r.marked, 0);
  const total = summaryRows.reduce((n, r) => n + r.total, 0);

  const toggleBin = (bin: number) =>
    setSelectedBins((prev) => {
      const next = new Set(prev);
      if (next.has(bin)) next.delete(bin);
      else next.add(bin);
      return next;
    });

  const toggle = (lv: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(lv)) next.delete(lv);
      else next.add(lv);
      return next;
    });

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 font-mono text-sm transition-colors ${
      active
        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    }`;

  // Level chip with the marked ratio filled in blue from the left; the rest keeps
  // the default chip look. Selection is shown with a ring.
  const ratioChip = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 font-mono text-sm transition-[box-shadow,opacity] hover:opacity-80
     [--m:#257de0] dark:[--m:#338ced] ${
       active
         ? "border-neutral-900 ring-2 ring-neutral-900 ring-offset-1 ring-offset-background font-bold dark:border-neutral-100 dark:ring-neutral-100"
         : "border-neutral-300 dark:border-neutral-700"
     }`;
  const ratioStyle = (lv: number) => {
    const c = levelCounts.get(lv);
    const pct = c && c.total > 0 ? (c.marked / c.total) * 100 : 0;
    return {
      background: `linear-gradient(to right, var(--m) ${pct}%, transparent ${pct}%)`,
    };
  };

  return (
    <>
      <div className="mb-4">
        <p className="mb-2 text-sm">レベル（複数選択可）</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="レベル">
          <button
            type="button"
            className={chip(selected.size === 0)}
            aria-pressed={selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            ALL
          </button>
          {levels.map((lv) => (
            <button
              key={lv}
              type="button"
              className={signedIn ? ratioChip(selected.has(lv)) : chip(selected.has(lv))}
              style={signedIn ? ratioStyle(lv) : undefined}
              aria-pressed={selected.has(lv)}
              title={
                signedIn
                  ? `Lv${lv}: マーク済み ${levelCounts.get(lv)?.marked ?? 0} / ${levelCounts.get(lv)?.total ?? 0} 譜面`
                  : undefined
              }
              onClick={() => toggle(lv)}
            >
              {lv}
            </button>
          ))}
        </div>
      </div>

      {signedIn === false && (
        <p className="mb-3 text-sm text-neutral-500">
          <Link href="/login" className="underline underline-offset-4">
            ログイン
          </Link>
          するとマークの数が表示されます
        </p>
      )}

      <h2 className="text-base font-semibold">BPM別 マーク数（EX譜面）</h2>
      <p className="mb-1 text-sm text-neutral-500">
        {selectedBins.size > 0 && `BPM ${[...selectedBins].sort((a, b) => a - b).map(bpmBinLabel).join(", ")}：`}
        マーク済み {totalMarked} / {total} 譜面
        {total > 0 && `（${Math.round((totalMarked / total) * 100)}%）`}
        {selectedBins.size > 0 && (
          <button
            type="button"
            className="ml-2 underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100"
            onClick={() => setSelectedBins(new Set())}
          >
            BPM選択を解除
          </button>
        )}
      </p>
      <p className="mb-3 text-xs text-neutral-500">行をクリックでBPMを絞り込み（複数選択可）</p>

      <div className="mb-3 flex gap-4 text-xs text-neutral-600 dark:text-neutral-400">
        <span className="flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${MARKED}`} aria-hidden="true" />
          マーク済み
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${UNMARKED}`} aria-hidden="true" />
          未マーク
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">該当する譜面がありません</p>
      ) : (
        <table className="w-full border-separate border-spacing-y-0.5 text-sm">
          <thead className="sr-only">
            <tr>
              <th>BPM</th>
              <th>グラフ</th>
              <th>マーク済み / 合計</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const unmarked = r.total - r.marked;
              const pct = Math.round((r.marked / r.total) * 100);
              const on = selectedBins.has(r.bin);
              const dim = selectedBins.size > 0 && !on;
              return (
                <tr
                  key={r.bin}
                  className={`group cursor-pointer ${on ? "bg-neutral-200/70 dark:bg-neutral-800" : ""} ${dim ? "opacity-40" : ""}`}
                  tabIndex={0}
                  aria-selected={on}
                  onClick={() => toggleBin(r.bin)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleBin(r.bin);
                    }
                  }}
                  title={`BPM ${bpmBinRange(r.bin)}: マーク済み ${r.marked} / 未マーク ${unmarked} / 合計 ${r.total}（${pct}%）`}
                >
                  <th
                    scope="row"
                    className={`w-12 pr-2 text-right font-mono text-xs ${on ? "font-bold text-neutral-900 dark:text-neutral-100" : "font-normal text-neutral-600 dark:text-neutral-400"}`}
                  >
                    {bpmBinLabel(r.bin)}
                  </th>
                  <td className="py-0.5">
                    <div
                      className="flex h-4 gap-0.5 group-hover:opacity-80"
                      style={{ width: `${(r.total / max) * 100}%` }}
                    >
                      {r.marked > 0 && (
                        <div
                          className={`h-full rounded-l-sm ${unmarked === 0 ? "rounded-r-sm" : ""} ${MARKED}`}
                          style={{ flexGrow: r.marked }}
                        />
                      )}
                      {unmarked > 0 && (
                        <div
                          className={`h-full rounded-r-sm ${r.marked === 0 ? "rounded-l-sm" : ""} ${UNMARKED}`}
                          style={{ flexGrow: unmarked }}
                        />
                      )}
                    </div>
                  </td>
                  <td className="w-24 pl-2 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    {r.marked}/{r.total}
                    <span className="ml-1 text-neutral-500">{pct}%</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {signedIn && (
        <section className="mt-8">
          <h2 className="text-base font-semibold">マーク済み譜面</h2>
          <p className="mb-2 text-sm text-neutral-500">{listedMarked} 曲</p>
          {markError && <p className="mb-2 text-sm text-red-600">保存に失敗しました: {markError}</p>}
          <ul className="flex flex-col gap-1">
            {listedSongs.map((s) => (
              <SongRow
                key={s.chartId}
                song={s}
                marked={marked.has(s.chartId)}
                canMark
                onToggle={toggleListed}
                onToggleTag={toggleTag}
                onEdit={signedIn ? editor.open : undefined}
              />
            ))}
          </ul>
        </section>
      )}
      {editor.dialog}
    </>
  );
}
