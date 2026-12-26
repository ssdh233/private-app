import { type Chart, findChart } from "../songs";
import tablesJson from "./tables.json";

/** branch: the 譜面分岐 the tier is for. */
type TierChart = { title: string; ura: boolean; branch?: string };

type Table = { label: string; author: string; date: string; tiers: { tier: string; charts: TierChart[] }[] };

/**
 * How hard charts are to 全良, one table per ★, hardest tier first: the whole tables made for the arcade version. Charts
 * that are not in the song data (arcade only) are not shown; they appear once their song is added.
 */
export const TABLES = (tablesJson as Table[]).map((table) => ({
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

const labels = new Map<Chart, string[]>();
for (const { label, tiers } of TABLES)
  for (const { tier, charts } of tiers)
    for (const { chart, branch } of charts) {
      // The arcade ★ can differ; the tiers of each table are on their own scale.
      const other = label === (chart.level <= 5 ? "★5以下" : `★${chart.level}`) ? "" : `${label}の`;
      labels.set(chart, [...(labels.get(chart) ?? []), `${other}${tier}${branch ? `(${branch})` : ""}`]);
    }

/** "全良難易度 地力A" or "全良難易度 19/30"; one tier per 譜面分岐, hardest first; null when the chart is in no table. */
export function zenryoLabel(chart: Chart | undefined) {
  const tiers = chart && labels.get(chart);
  return tiers ? `全良難易度 ${tiers.join(" / ")}` : null;
}
