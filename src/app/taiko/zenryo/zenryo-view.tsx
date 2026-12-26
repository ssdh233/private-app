"use client";

import { useState } from "react";
import { ChartRow } from "../chart-row";
import { kaCount } from "../group";
import { type Chart, findChart } from "../songs";
import { useBest } from "../use-best";
import tablesJson from "./tables.json";

/** branch: the 譜面分岐 the tier is for. */
type TierChart = { title: string; ura: boolean; branch?: string };

type Table = { label: string; author: string; date: string; tiers: { tier: string; charts: TierChart[] }[] };

/**
 * How hard charts are to 全良, one table per ★, hardest tier first: the whole tables made for the arcade version. Charts
 * that are not in the song data (arcade only) are not shown; they appear once their song is added.
 */
const TABLES = (tablesJson as Table[]).map((table) => ({
  ...table,
  tiers: table.tiers
    .map(({ tier, charts }) => ({
      tier,
      charts: charts.flatMap(({ title, ura, branch }) => {
        const chart = findChart(title, ura);
        return chart ? { chart, branch } : [];
      }),
    }))
    .filter((t) => t.charts.length > 0),
}));

export function ZenryoView() {
  const [table, setTable] = useState(TABLES[0]);
  const { signedOut, error, bestOf } = useBest();
  const isPerfect = (c: Chart) => {
    const best = bestOf?.(c);
    return !!best && kaCount(best) === 0;
  };
  /** "3 / 14"; without the first number while the results are not known. A chart with several branches counts once. */
  const progress = (list: Chart[]) => {
    const unique = [...new Set(list)];
    return `${bestOf ? `全良 ${unique.filter(isPerfect).length} / ` : ""}${unique.length} 譜面`;
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="難易度">
        {TABLES.map((t) => (
          <button
            key={t.label}
            type="button"
            aria-pressed={t === table}
            onClick={() => setTable(t)}
            className={`rounded-full border px-2.5 py-0.5 text-sm transition-colors ${
              t === table
                ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <h2 className="text-base font-semibold">{table.label} 全良難易度表</h2>
      <p className="mb-1 text-sm tabular-nums text-neutral-500">
        {progress(table.tiers.flatMap((t) => t.charts.map((c) => c.chart)))}
      </p>
      <p className="mb-4 text-xs text-neutral-500">
        上ほど難しい。作成: {table.author}（アーケード版、{table.date} 時点）。アーケードにしかない曲は載せていません。
      </p>
      {signedOut && <p className="mb-4 text-sm text-neutral-500">ログインするとベストリザルトが表示されます</p>}
      {error && <p className="mb-4 text-sm text-red-600">記録の読み込みに失敗しました: {error}</p>}
      <div className="flex flex-col gap-6">
        {table.tiers.map(({ tier, charts }) => (
          <section key={tier} aria-label={tier}>
            <h3 className="flex items-baseline gap-2 border-b border-neutral-300 pb-1 font-semibold dark:border-neutral-700">
              {tier}
              <span className="text-xs font-normal tabular-nums text-neutral-500">{progress(charts.map((c) => c.chart))}</span>
            </h3>
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {charts.map(({ chart, branch }) => (
                <ChartRow key={`${chart.id}|${branch}`} chart={chart} best={bestOf?.(chart)} note={branch && `${branch}譜面`} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
