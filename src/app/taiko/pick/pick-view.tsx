"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { sample } from "@/lib/sample";
import { bestResults, kaColor, kaCount, kaLabel } from "../group";
import { bpmBin, type Chart, charts } from "../songs";
import { type TaikoRecord, useRecords } from "../use-taiko";
import { type LastPick, loadLastPick, saveLastPick } from "./last-pick";

/**
 * Pick groups, highest first: ★ min..max share one section and pick `count` charts by default
 * (adjustable with the −/+ buttons). Keyed by max.
 */
const GROUPS: readonly { min: number; max: number; count: number; label: string }[] = [
  { min: 10, max: 10, count: 1, label: "★10" },
  { min: 9, max: 9, count: 2, label: "★9" },
  { min: 8, max: 8, count: 3, label: "★8" },
  { min: 7, max: 7, count: 3, label: "★7" },
  { min: 6, max: 6, count: 2, label: "★6" },
  { min: 1, max: 5, count: 1, label: "~★5" },
];
const GROUP_BY_KEY = new Map(GROUPS.map((g) => [g.max, g]));
const DEFAULT_COUNTS: Record<number, number> = Object.fromEntries(GROUPS.map((g) => [g.max, g.count]));

const byId = new Map(charts.map((c) => [c.id, c]));

/** With the pass a DLC or deleted song needs nothing else; songs with only `pass` need it. */
const isIncluded = (c: Chart, { dlc, pass, deleted }: { dlc: boolean; pass: boolean; deleted: boolean }) =>
  c.pass && pass ? true : c.dlc || c.deleted ? (dlc || !c.dlc) && (deleted || !c.deleted) : !c.pass;

const never = () => () => {};

export function PickView() {
  // The last pick is only known in the browser, not when the page is built.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return inBrowser ? <Pick /> : <p className="text-sm text-neutral-500">読み込み中…</p>;
}

function Pick() {
  // Charts and groups that no longer exist are dropped.
  const [result, setResult] = useState<LastPick | null>(() => {
    const last = loadLastPick();
    return (
      last && {
        ...last,
        groups: last.groups
          .filter((g) => GROUP_BY_KEY.has(g.key))
          .map((g) => ({
            ...g,
            candidates: g.candidates.filter((id) => byId.has(id)),
            picked: g.picked.filter((id) => byId.has(id)),
          })),
      }
    );
  });
  const [dlc, setDlc] = useState(result?.dlc ?? true);
  const [pass, setPass] = useState(result?.pass ?? true);
  const [deleted, setDeleted] = useState(result?.deleted ?? false);
  const [skipPerfectChoice, setSkipPerfect] = useState(result?.skipPerfect ?? false);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(result?.bins));
  const [counts, setCounts] = useState<Record<number, number>>({ ...DEFAULT_COUNTS, ...result?.counts });

  // Signed out: records stays undefined, no results are shown and 全良 is not known.
  const { signedOut, records, error: recordsError } = useRecords();
  const bestOf = useMemo(() => {
    const best = records && bestResults(records);
    return best && ((c: Chart) => best(c.title, c.ura ? "おに（裏）" : "おに") ?? null);
  }, [records]);
  const isPerfect = useMemo(
    () => (c: Chart) => {
      const best = bestOf?.(c);
      return !!best && kaCount(best) === 0;
    },
    [bestOf],
  );
  const skipPerfect = !signedOut && skipPerfectChoice;

  const pool = useMemo(
    () => charts.filter((c) => isIncluded(c, { dlc, pass, deleted }) && !(skipPerfect && isPerfect(c))),
    [dlc, pass, deleted, skipPerfect, isPerfect],
  );
  const bins = useMemo(() => [...new Set(pool.map((c) => bpmBin(c.bpm)))].sort((a, b) => a - b), [pool]);
  const pickedCount = result?.groups.reduce((n, g) => n + g.picked.length, 0) ?? 0;

  const updateResult = (next: LastPick) => {
    setResult(next);
    saveLastPick(next);
  };

  const toggleBin = (bin: number) => {
    const next = new Set(selected);
    if (!next.delete(bin)) next.add(bin);
    setSelected(next);
  };

  // Random charts from the selected BPM bins, counts[key] per group; fewer when a group runs short.
  const pick = () => {
    const inBins = pool.filter((c) => selected.has(bpmBin(c.bpm)));
    updateResult({
      dlc,
      pass,
      deleted,
      skipPerfect,
      bins: [...selected],
      counts,
      groups: GROUPS.map(({ min, max }) => {
        const candidates = inBins.filter((c) => c.level >= min && c.level <= max).map((c) => c.id);
        return { key: max, candidates, picked: sample(candidates, counts[max]) };
      }).filter((g) => g.candidates.length > 0),
    });
  };

  // The candidates of a result group, without those that became 全良 since the pick.
  const candidatesOf = (g: LastPick["groups"][number]) =>
    result?.skipPerfect ? g.candidates.filter((id) => !isPerfect(byId.get(id)!)) : g.candidates;

  // Picks one group again from the candidates it had.
  const repick = (key: number) => {
    if (!result) return;
    updateResult({
      ...result,
      groups: result.groups.map((g) => (g.key === key ? { ...g, picked: sample(candidatesOf(g), counts[key]) } : g)),
    });
  };

  // +1 adds one random unpicked candidate, −1 removes one random picked chart. The new count is
  // kept for later picks.
  const changeCount = (key: number, delta: 1 | -1) => {
    const group = result?.groups.find((g) => g.key === key);
    if (!result || !group) return;
    const { picked } = group;
    const [changed] = sample(delta === 1 ? candidatesOf(group).filter((id) => !picked.includes(id)) : picked, 1);
    if (!changed) return;
    const nextPicked = delta === 1 ? [...picked, changed] : picked.filter((id) => id !== changed);
    const nextCounts = { ...counts, [key]: nextPicked.length };
    setCounts(nextCounts);
    updateResult({
      ...result,
      counts: nextCounts,
      groups: result.groups.map((g) => (g.key === key ? { ...g, picked: nextPicked } : g)),
    });
  };

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-0.5 text-sm tabular-nums transition-colors disabled:opacity-40 ${
      active
        ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
        : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    }`;
  const stepper =
    "h-6 w-6 rounded-md border border-neutral-300 leading-none hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900";

  return (
    <>
      <div className="mb-4">
        <p className="mb-2 text-sm">対象に含める</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="対象に含める">
          <button type="button" className={chip(dlc)} aria-pressed={dlc} onClick={() => setDlc(!dlc)}>
            DLC
          </button>
          <button type="button" className={chip(pass)} aria-pressed={pass} onClick={() => setPass(!pass)}>
            サブスク
          </button>
          <button type="button" className={chip(deleted)} aria-pressed={deleted} onClick={() => setDeleted(!deleted)}>
            削除曲
          </button>
        </div>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-sm">ベストリザルト</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="ベストリザルト">
          <button
            type="button"
            className={chip(!skipPerfect)}
            aria-pressed={!skipPerfect}
            onClick={() => setSkipPerfect(false)}
          >
            すべて
          </button>
          <button
            type="button"
            className={chip(skipPerfect)}
            aria-pressed={skipPerfect}
            disabled={signedOut}
            onClick={() => setSkipPerfect(true)}
          >
            全良以外
          </button>
        </div>
      </div>

      <div className="mb-4">
        <p className="mb-2 text-sm">BPM（複数選択可）</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="BPM">
          {bins.map((bin) => (
            <button
              key={bin}
              type="button"
              className={chip(selected.has(bin))}
              aria-pressed={selected.has(bin)}
              title={`BPM ${bin - 5}〜${bin + 4}`}
              onClick={() => toggleBin(bin)}
            >
              {bin}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        // 全良 is not known until the records are there.
        disabled={!bins.some((bin) => selected.has(bin)) || (skipPerfect && !records)}
        onClick={pick}
        className="mb-6 rounded-md bg-[#257de0] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40 dark:bg-[#338ced]"
      >
        選曲
      </button>

      {result && (
        <section>
          <h2 className="text-base font-semibold">選曲結果</h2>
          <p className="mb-2 text-sm text-neutral-500">{pickedCount} 曲</p>
          {recordsError && <p className="mb-2 text-sm text-red-600">記録の読み込みに失敗しました: {recordsError}</p>}
          {result.groups.length === 0 && <p className="text-sm text-neutral-500">該当する譜面がありません</p>}
          <div className="flex flex-col gap-4">
            {result.groups.map((g) => {
              const candidates = candidatesOf(g);
              const noMore = candidates.every((id) => g.picked.includes(id));
              return (
                <div key={g.key}>
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{GROUP_BY_KEY.get(g.key)?.label}</h3>
                    <div className="flex items-center gap-1 text-sm">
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
                        disabled={noMore}
                        aria-label="1曲増やす"
                        title={noMore ? "候補がこれ以上ありません" : undefined}
                        className={stepper}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => repick(g.key)}
                      disabled={noMore}
                      title={noMore ? "候補がこれ以上ありません" : `候補 ${candidates.length} 譜面から再抽選`}
                      className="rounded-md border border-neutral-300 px-2 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-900"
                    >
                      再抽選
                    </button>
                  </div>
                  <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {g.picked
                      .map((id) => byId.get(id)!)
                      .sort((a, b) => b.level - a.level)
                      .map((c) => (
                        <ChartRow
                          key={c.id}
                          chart={c}
                          best={bestOf?.(c)}
                        />
                      ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

/** best: null = not played yet, undefined = not known. */
function ChartRow({ chart: c, best }: { chart: Chart; best: TaikoRecord | null | undefined }) {
  return (
    <li className="flex items-baseline gap-3 px-1 py-2 text-sm">
      <span className="w-8 shrink-0 tabular-nums">★{c.level}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">
          {c.title}
          {c.ura && "（裏）"}
        </span>
        <span className="text-xs text-neutral-500">
          {[c.genre, c.dlc && "DLC", c.pass && "サブスク", c.hidden && "隠し曲", c.deleted && "削除曲"].filter(Boolean).join("・")}
        </span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        {best !== undefined && (
          <span className={`block font-semibold ${best ? kaColor(best) : "text-neutral-500"}`}>
            {best ? kaLabel(best) : "-"}
          </span>
        )}
        <span className="text-xs text-neutral-500">BPM {c.bpmText}</span>
      </span>
    </li>
  );
}
