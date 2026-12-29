"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { sample } from "@/lib/sample";
import { useEditor } from "../edit-dialog";
import { bpmBinLabel, bpmBinRange, songBin } from "../bpm-bin";
import { SongRow } from "../song-row";
import type { ChartEdit } from "../use-edits";
import { useMarks } from "../use-marks";
import { type Song, useSongs } from "../use-songs";
import { type LastPick, useLastPick } from "./use-last-pick";

const binOf = (s: Song) => songBin(s);

/**
 * Pick groups, highest first: levels min..max share one section and pick `count` charts by
 * default (adjustable with the −/+ buttons). Keyed by max.
 */
const GROUPS: readonly { min: number; max: number; count: number; label: string }[] = [
  { min: 50, max: 50, count: 1, label: "50" },
  { min: 49, max: 49, count: 2, label: "49" },
  { min: 48, max: 48, count: 3, label: "48" },
  { min: 47, max: 47, count: 3, label: "47" },
  { min: 46, max: 46, count: 2, label: "46" },
  { min: 44, max: 45, count: 2, label: "44-45" },
  { min: 41, max: 43, count: 2, label: "41-43" },
  { min: Number.NEGATIVE_INFINITY, max: 40, count: 1, label: "~40" },
];
const GROUP_BY_KEY = new Map(GROUPS.map((g) => [g.max, g]));
/** Pick group key (its max level) of a chart. */
const groupOf = (s: Song) => GROUPS.find((g) => s.level >= g.min && s.level <= g.max)!.max;

const DEFAULT_COUNTS: Record<number, number> = Object.fromEntries(
  GROUPS.map((g) => [g.max, g.count]),
);

export function PickView() {
  const { songs, error, allTags, saveEdit, toggleTag, tagError } = useSongs();
  const lastPick = useLastPick();
  if (error)
    return <p className="text-sm text-red-600">曲データの読み込みに失敗しました: {error}</p>;
  if (!songs || !lastPick.ready)
    return <p className="text-sm text-neutral-500">読み込み中…</p>;
  return (
    <>
      {lastPick.error && (
        <p className="mb-2 text-sm text-red-600">
          選曲結果の保存/読み込みに失敗しました: {lastPick.error}
        </p>
      )}
      {tagError && (
        <p className="mb-2 text-sm text-red-600">タグの保存に失敗しました: {tagError}</p>
      )}
      <Pick
        songs={songs}
        allTags={allTags}
        saveEdit={saveEdit}
        toggleTag={toggleTag}
        initial={lastPick.initial}
        onPick={lastPick.save}
      />
    </>
  );
}

function Pick({
  songs,
  allTags,
  saveEdit,
  toggleTag,
  initial,
  onPick,
}: {
  songs: Song[];
  allTags: string[];
  saveEdit: (chartId: string, edit: ChartEdit) => Promise<string | null>;
  toggleTag: (chartId: string, tag: string) => void;
  /** The last pick, shown again. */
  initial: LastPick | null;
  /** Called with every new or changed pick, to store it. */
  onPick: (pick: LastPick) => void;
}) {
  const { signedIn, marked, loading, toggle: toggleMark, error: markError } = useMarks();
  const editor = useEditor(songs, allTags, saveEdit);
  // EX charts only; マーク済みのみ / 全曲. Signed out: 全曲 only.
  const [onlyMarkedChoice, setOnlyMarked] = useState(initial?.onlyMarked ?? true);
  const onlyMarked = signedIn === true && onlyMarkedChoice;
  const pool = useMemo(
    () => songs.filter((s) => s.difficulty === "EX" && (!onlyMarked || marked.has(s.chartId))),
    [songs, marked, onlyMarked],
  );
  const bins = useMemo(() => [...new Set(pool.map(binOf))].sort((a, b) => a - b), [pool]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(initial?.bins));
  // Charts to pick per group key.
  const [counts, setCounts] = useState<Record<number, number>>({
    ...DEFAULT_COUNTS,
    ...initial?.counts,
  });
  const byId = useMemo(() => new Map(songs.map((s) => [s.chartId, s])), [songs]);
  // The last pick. Candidates are kept so a group can be re-picked from them. Rows are looked
  // up in songs so they reflect edits; charts and groups that no longer exist are dropped.
  const [result, setResult] = useState<LastPick | null>(
    () =>
      initial && {
        ...initial,
        groups: initial.groups
          .filter((g) => GROUP_BY_KEY.has(g.key))
          .map((g) => ({
            ...g,
            candidates: g.candidates.filter((id) => byId.has(id)),
            picked: g.picked.filter((id) => byId.has(id)),
          })),
      },
  );
  const updateResult = (next: LastPick) => {
    setResult(next);
    onPick(next);
  };
  const pickedCount = result?.groups.reduce((n, g) => n + g.picked.length, 0) ?? 0;

  const toggleBin = (bin: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(bin)) next.delete(bin);
      else next.add(bin);
      return next;
    });

  // Random charts from the selected BPM bins, counts[key] per group. Fewer when a group runs
  // short. Highest level first.
  const pick = () => {
    const groups = new Map<number, Song[]>(); // group key -> candidates
    for (const s of pool) {
      if (!selected.has(binOf(s))) continue;
      const key = groupOf(s);
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    updateResult({
      onlyMarked,
      bins: [...selected],
      counts,
      groups: [...groups.entries()]
        .sort(([a], [b]) => b - a)
        .map(([key, list]) => {
          const candidates = list.map((s) => s.chartId);
          return { key, candidates, picked: sample(candidates, counts[key] ?? 0) };
        }),
    });
  };

  // The candidates a group can be picked from now: a マーク済みのみ pick leaves out charts
  // unmarked since then (they come back when marked again).
  const liveCandidates = (candidates: string[]) =>
    result?.onlyMarked ? candidates.filter((id) => marked.has(id)) : candidates;

  // Picks one group again from the candidates it has now.
  const repick = (key: number) => {
    if (!result) return;
    updateResult({
      ...result,
      groups: result.groups.map((g) =>
        g.key === key ? { ...g, picked: sample(liveCandidates(g.candidates), counts[key] ?? 0) } : g,
      ),
    });
  };

  // Changes a result group's chart count by ±1: +1 adds one random unpicked candidate, −1
  // removes one random picked chart. The new count is kept for later picks.
  const changeCount = (key: number, delta: 1 | -1) => {
    const group = result?.groups.find((g) => g.key === key);
    if (!result || !group) return;
    const { picked } = group;
    let nextPicked: string[];
    if (delta === 1) {
      const rest = liveCandidates(group.candidates).filter((id) => !picked.includes(id));
      nextPicked = [...picked, ...sample(rest, 1)];
    } else {
      const drop = new Set(sample(picked, 1));
      nextPicked = picked.filter((id) => !drop.has(id));
    }
    const nextCounts = { ...counts, [key]: nextPicked.length };
    setCounts(nextCounts);
    updateResult({
      ...result,
      counts: nextCounts,
      groups: result.groups.map((g) => (g.key === key ? { ...g, picked: nextPicked } : g)),
    });
  };

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 font-mono text-sm transition-colors disabled:opacity-40 ${
      active
        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    }`;

  const stepper =
    "h-6 w-6 rounded-md border border-neutral-300 leading-none hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900";

  if (signedIn === undefined || loading)
    return <p className="text-sm text-neutral-500">読み込み中…</p>;

  return (
    <>
      <div className="mb-4">
        <p className="mb-2 text-sm">対象</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="対象">
          <button
            type="button"
            className={chip(onlyMarked)}
            aria-pressed={onlyMarked}
            disabled={!signedIn}
            onClick={() => setOnlyMarked(true)}
          >
            マーク済みのみ
          </button>
          <button
            type="button"
            className={chip(!onlyMarked)}
            aria-pressed={!onlyMarked}
            onClick={() => setOnlyMarked(false)}
          >
            全曲
          </button>
        </div>
        {signedIn === false && (
          <p className="mt-2 text-xs text-neutral-500">
            <Link href="/login" className="underline underline-offset-4">
              ログイン
            </Link>
            するとマークした譜面から選曲できます
          </p>
        )}
      </div>

      {bins.length === 0 ? (
        <p className="text-sm text-neutral-500">マークしたEX譜面がありません</p>
      ) : (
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
        </>
      )}

      {result && (
        <section>
          <h2 className="text-base font-semibold">
            選曲結果（{result.onlyMarked ? "マーク済みEX譜面" : "全EX譜面"}）
          </h2>
          <p className="mb-2 text-sm text-neutral-500">{pickedCount} 曲</p>
          {markError && (
            <p className="mb-2 text-sm text-red-600">保存に失敗しました: {markError}</p>
          )}
          {result.groups.length === 0 ? (
            <p className="text-sm text-neutral-500">該当する譜面がありません</p>
          ) : (
            // One section per pick group (GROUPS) that has candidates.
            <div className="flex flex-col gap-4">
              {result.groups.map((g) => {
                const candidates = liveCandidates(g.candidates);
                const canAdd = candidates.some((id) => !g.picked.includes(id));
                // Also when a picked chart was unmarked: picking again drops it.
                const canRepick = canAdd || g.picked.some((id) => !candidates.includes(id));
                return (
                  <div key={g.key}>
                    <div className="mb-1 flex items-center gap-2">
                      <h3 className="font-mono text-sm font-semibold">
                        {GROUP_BY_KEY.get(g.key)?.label}
                      </h3>
                      <div className="flex items-center gap-1 font-mono text-sm">
                        <button
                          type="button"
                          onClick={() => changeCount(g.key, -1)}
                          disabled={g.picked.length === 0}
                          aria-label="1曲減らす"
                          className={stepper}
                        >
                          −
                        </button>
                        <span className="w-5 text-center tabular-nums">{g.picked.length}</span>
                        <button
                          type="button"
                          onClick={() => changeCount(g.key, 1)}
                          disabled={!canAdd}
                          aria-label="1曲増やす"
                          title={canAdd ? undefined : "候補がこれ以上ありません"}
                          className={stepper}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => repick(g.key)}
                        disabled={!canRepick}
                        title={
                          canRepick
                            ? `候補 ${candidates.length} 譜面から再抽選`
                            : "候補がこれ以上ありません"
                        }
                        className="rounded-md border border-neutral-300 px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900"
                      >
                        再抽選
                      </button>
                    </div>
                    <ul className="flex flex-col gap-1">
                      {g.picked
                        .map((id) => byId.get(id)!)
                        .sort((a, b) => b.level - a.level)
                        .map((s) => (
                          <SongRow
                            key={s.chartId}
                            song={s}
                            marked={marked.has(s.chartId)}
                            canMark={!!signedIn}
                            onToggle={toggleMark}
                            onToggleTag={toggleTag}
                            onEdit={signedIn ? editor.open : undefined}
                          />
                        ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
      {editor.dialog}
    </>
  );
}
