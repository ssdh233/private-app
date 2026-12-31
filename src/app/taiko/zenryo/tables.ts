import { type Chart, charts, findChart } from "../songs";
import tablesJson from "./tables.json";

/** branch: the 譜面分岐 the tier is for. */
type TierChart = { title: string; ura: boolean; branch?: string };

type Table = { label: string; author: string; date: string; tiers: { tier: string; charts: TierChart[] }[] };

/**
 * How hard charts are to 全良, one table per ★, hardest tier first: the whole tables made for the arcade version. Charts
 * that are not in the song data (arcade only) are not shown; they appear once their song is added.
 */
const RATED = (tablesJson as Table[]).map((table) => ({
  ...table,
  tiers: table.tiers
    .map(({ tier, charts }) => ({
      // Numbered tiers get the highest of their table: "19/30".
      tier: /^\d+$/.test(tier) ? `${tier}/${table.tiers[0].tier}` : tier,
      charts: charts.flatMap(({ title, ura, branch }) => {
        const chart = findChart(title, ura);
        return chart ? { chart, branch } : [];
      }),
    }))
    .filter((t) => t.charts.length > 0),
}));

/** The table for the ★ of a chart. */
const tableOf = (chart: Chart) => (chart.level <= 5 ? "★5以下" : `★${chart.level}`);

const labels = new Map<Chart, string[]>();
for (const { label, tiers } of RATED)
  for (const { tier, charts } of tiers)
    for (const { chart, branch } of charts) {
      // The arcade ★ can differ; the tiers of each table are on their own scale.
      const other = label === tableOf(chart) ? "" : `${label}の`;
      labels.set(chart, [...(labels.get(chart) ?? []), `${other}${tier}${branch ? `(${branch})` : ""}`]);
    }

/**
 * The tables, each with the charts of its ★ that are in none of them as the last tier. Without the 削除曲, which only keep
 * their label.
 */
export const TABLES = RATED.map((table) => {
  const unrated = charts
    .filter((c) => tableOf(c) === table.label && !labels.has(c))
    .sort((a, b) => b.level - a.level)
    .map((chart) => ({ chart, branch: undefined }));
  const tiers = [...table.tiers, { tier: "未分類", charts: unrated }]
    .map((t) => ({ ...t, charts: t.charts.filter((c) => !c.chart.deleted) }))
    .filter((t) => t.charts.length > 0);
  return { ...table, tiers };
});

/** "全良難易度 地力A" or "全良難易度 19/30"; one tier per 譜面分岐, hardest first; null when the chart is in no table. */
export function zenryoLabel(chart: Chart | undefined) {
  const tiers = chart && labels.get(chart);
  return tiers ? `全良難易度 ${tiers.join(" / ")}` : null;
}
