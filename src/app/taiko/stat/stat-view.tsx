"use client";

import { useMemo, useState } from "react";
import { groupRecords, notCleared } from "../group";
import { bpmBin, type Chart, chartOf, charts } from "../songs";
import { SignInPrompt } from "../taiko-nav";
import { TimedChartRow } from "../timed-chart-row";
import { usePlayTimes } from "../use-play-times";
import { type TaikoRecord, useRecords } from "../use-taiko";
import { zenryoLabel } from "../zenryo/tables";

/** In the order of the bars. The colors are those of the results in the lists. */
const STATES = [
  { key: "perfect", label: "全良", color: "bg-yellow-500 dark:bg-yellow-400" },
  { key: "fullCombo", label: "フルコン", color: "bg-neutral-600 dark:bg-neutral-300" },
  { key: "missed", label: "未フルコン", color: "bg-red-600 dark:bg-red-500" },
  { key: "failed", label: "未クリア", color: "bg-red-900/40 dark:bg-red-500/40" },
  { key: "unplayed", label: "未プレイ", color: "bg-neutral-200 dark:bg-neutral-800" },
] as const;
type StateKey = (typeof STATES)[number]["key"];

/** results: best first; undefined = not played yet. */
type Entry = { chart: Chart; state: StateKey; results?: TaikoRecord[] };

/** What was reached in any result: the one with the fewest 可 is not always the one with the full combo. */
const stateOf = (results: TaikoRecord[]): StateKey =>
  notCleared(results)
    ? "failed"
    : results.some((r) => r.ka === 0 && r.fuka === 0)
      ? "perfect"
      : results.some((r) => r.fuka === 0)
        ? "fullCombo"
        : "missed";

const levelOf = (e: Entry) => e.chart.level;
/** ★1 to ★5 are counted together, as 5. */
const levelGroupOf = (e: Entry) => Math.max(5, levelOf(e));
const binOf = (e: Entry) => bpmBin(e.chart.bpm);
/** Nothing selected = everything. */
const isIn = (selected: ReadonlySet<number>, value: number) => selected.size === 0 || selected.has(value);

function toggled(selected: ReadonlySet<number>, value: number) {
  const next = new Set(selected);
  if (!next.delete(value)) next.add(value);
  return next;
}

const countStates = (entries: Entry[]) => {
  const counts: Record<StateKey, number> = { perfect: 0, fullCombo: 0, missed: 0, failed: 0, unplayed: 0 };
  for (const e of entries) counts[e.state]++;
  return counts;
};

export function StatView() {
  const { signedOut, records, error, reload } = useRecords();
  if (signedOut) return <SignInPrompt />;
  if (error) return <p className="text-sm text-red-600">読み込みに失敗しました: {error}</p>;
  if (!records) return <p className="text-sm text-neutral-500">読み込み中…</p>;
  if (!records.length) return <p className="text-sm text-neutral-500">まだ記録がありません</p>;
  return <Stat records={records} reload={reload} />;
}

function Stat({ records, reload }: { records: TaikoRecord[]; reload: () => Promise<void> }) {
  const playTimes = usePlayTimes();
  const [withUnplayed, setWithUnplayed] = useState(false);
  const [levels, setLevels] = useState<ReadonlySet<number>>(new Set());
  const [bins, setBins] = useState<ReadonlySet<number>>(new Set());

  /** others: played charts whose ★ and BPM are not known. */
  const { played, unplayed, others } = useMemo(() => {
    const played = new Map<Chart, Entry>();
    let others = 0;
    for (const group of groupRecords(records)) {
      const chart = chartOf(group[0].title, group[0].difficulty);
      if (chart) played.set(chart, { chart, state: stateOf(group), results: group });
      else others++;
    }
    const unplayed = charts
      .filter((c) => !c.deleted && !played.has(c))
      .map((chart): Entry => ({ chart, state: "unplayed" }));
    return { played: [...played.values()], unplayed, others };
  }, [records]);

  const entries = withUnplayed ? [...played, ...unplayed] : played;
  const states = withUnplayed ? STATES : STATES.filter((s) => s.key !== "unplayed");
  const matches = (e: Entry) => isIn(levels, levelGroupOf(e)) && isIn(bins, binOf(e));
  const total = entries.filter(matches);
  const counts = countStates(total);
  const order = (e: Entry) => STATES.findIndex((s) => s.key === e.state);
  const listed = played.filter(matches).sort((a, b) => levelOf(b) - levelOf(a) || order(b) - order(a));
  const filtered = levels.size > 0 || bins.size > 0;
  // Without a filter these would be nearly all songs of the game.
  const listedUnplayed = filtered ? unplayed.filter(matches).sort((a, b) => levelOf(b) - levelOf(a)) : [];
  const list = (entries: Entry[]) => (
    <>
      <p className="text-sm tabular-nums text-neutral-500">{entries.length} 譜面</p>
      <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {entries.map(({ chart, results }) => (
          <TimedChartRow
            key={chart.id}
            chart={chart}
            best={results?.[0] ?? null}
            tier={zenryoLabel(chart)}
            results={results}
            onChanged={reload}
            playTimes={playTimes}
          />
        ))}
      </ul>
    </>
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-600 dark:text-neutral-400">
        {states.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className={`size-3 rounded-sm ${s.color}`} aria-hidden="true" />
            {s.label}
            <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{counts[s.key]}</span>
            {total.length > 0 && <span className="tabular-nums">{Math.round((counts[s.key] / total.length) * 100)}%</span>}
          </span>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <button
          type="button"
          aria-pressed={withUnplayed}
          onClick={() => setWithUnplayed(!withUnplayed)}
          className={`rounded-full border px-2.5 py-0.5 transition-colors ${
            withUnplayed
              ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
              : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          }`}
        >
          未プレイも含める
        </button>
        <span className="tabular-nums text-neutral-500">{total.length} 譜面</span>
        {filtered && (
          <button
            type="button"
            className="text-neutral-500 underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100"
            onClick={() => {
              setLevels(new Set());
              setBins(new Set());
            }}
          >
            絞り込みを解除
          </button>
        )}
      </div>
      <p className="mb-4 text-xs text-neutral-500">
        行を押すと絞り込めます（難易度・BPMとも複数選択可）。絞り込むと、未プレイの譜面も下に出ます。おに と おに（裏）だけの集計です。
        {others > 0 && `ほかの難易度や曲データにない曲の ${others} 譜面は含みません。`}
      </p>

      <BarChart
        title="難易度別"
        head="難易度"
        name={(v) => (v === 5 ? "★5以下" : `★${v}`)}
        entries={entries.filter((e) => isIn(bins, binOf(e)))}
        valueOf={levelGroupOf}
        descending
        states={states}
        selected={levels}
        onToggle={(v) => setLevels(toggled(levels, v))}
      />
      <BarChart
        title="BPM別"
        head="BPM"
        name={String}
        hint={(bin) => `BPM ${bin - 5}〜${bin + 4}`}
        entries={entries.filter((e) => isIn(levels, levelGroupOf(e)))}
        valueOf={binOf}
        states={states}
        selected={bins}
        onToggle={(v) => setBins(toggled(bins, v))}
      />

      <section>
        <h2 className="text-base font-semibold">プレイ済みの譜面</h2>
        {playTimes.error && (
          <p className="mt-2 text-sm text-red-600">プレイ時間の読み込みか保存に失敗しました: {playTimes.error}</p>
        )}
        {list(listed)}
      </section>
      {filtered && (
        <section className="mt-8">
          <h2 className="text-base font-semibold">未プレイの譜面</h2>
          {list(listedUnplayed)}
        </section>
      )}
    </>
  );
}

/** One stacked bar per value; its rows select what the rest of the page shows. */
function BarChart({
  title,
  head,
  name,
  hint = name,
  entries,
  valueOf,
  descending = false,
  states,
  selected,
  onToggle,
}: {
  title: string;
  head: string;
  name: (value: number) => string;
  /** The value in the tooltip. */
  hint?: (value: number) => string;
  entries: Entry[];
  valueOf: (entry: Entry) => number;
  descending?: boolean;
  states: readonly (typeof STATES)[number][];
  selected: ReadonlySet<number>;
  onToggle: (value: number) => void;
}) {
  const byValue = Map.groupBy(entries, valueOf);
  // A selected row stays even when it is empty now, so that it can be pressed again.
  const rows = [...new Set([...byValue.keys(), ...selected])]
    .sort((a, b) => (descending ? b - a : a - b))
    .map((value) => {
      const list = byValue.get(value) ?? [];
      return { value, total: list.length, counts: countStates(list) };
    });
  const max = Math.max(1, ...rows.map((r) => r.total));

  return (
    <section className="mb-8">
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">該当する譜面がありません</p>
      ) : (
        <table className="w-full border-separate border-spacing-y-0.5 text-xs tabular-nums">
          <thead>
            <tr>
              <th>
                <span className="sr-only">{head}</span>
              </th>
              {/* The bars get all the width the numbers leave. */}
              <th className="w-full">
                <span className="sr-only">グラフ</span>
              </th>
              {states.map((s) => (
                <th key={s.key} className="min-w-8 pb-0.5" title={s.label}>
                  <span className={`ml-auto block size-2.5 rounded-sm ${s.color}`} aria-hidden="true" />
                  <span className="sr-only">{s.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ value, total, counts }) => {
              const on = selected.has(value);
              return (
                <tr
                  key={value}
                  tabIndex={0}
                  aria-selected={on}
                  onClick={() => onToggle(value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onToggle(value);
                  }}
                  title={`${hint(value)}: ${states.map((s) => `${s.label} ${counts[s.key]}`).join(" / ")} / 合計 ${total}`}
                  className={`group cursor-pointer ${on ? "bg-neutral-200/70 dark:bg-neutral-800" : ""} ${
                    selected.size > 0 && !on ? "opacity-40" : ""
                  }`}
                >
                  <th
                    scope="row"
                    className={`min-w-10 pr-2 text-right whitespace-nowrap ${on ? "font-bold" : "font-normal text-neutral-600 dark:text-neutral-400"}`}
                  >
                    {name(value)}
                  </th>
                  <td className="py-0.5">
                    <div
                      className="flex h-4 gap-0.5 overflow-hidden rounded-r-sm group-hover:opacity-80"
                      style={{ width: `${(total / max) * 100}%` }}
                    >
                      {states.map(
                        (s) =>
                          counts[s.key] > 0 && (
                            <div key={s.key} className={`h-full min-w-0.5 ${s.color}`} style={{ flex: `${counts[s.key]} 0 0` }} />
                          ),
                      )}
                    </div>
                  </td>
                  {states.map((s) => (
                    <td key={s.key} className={`pl-2 text-right ${counts[s.key] ? "" : "text-neutral-400 dark:text-neutral-600"}`}>
                      {counts[s.key]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
