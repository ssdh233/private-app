import type { TaikoRecord } from "./use-taiko";

/** Titles are compared without full/half width, case and spaces. */
export const titleKey = (title: string) => title.normalize("NFKC").toLowerCase().replace(/\s/g, "");

/** The title as shown. It is saved without （裏）, as in the song data. */
export const shownTitle = (r: Pick<TaikoRecord, "title" | "difficulty">) =>
  r.difficulty === "おに（裏）" ? `${r.title}（裏）` : r.title;

/** 可 with 1 不可 counted as 2 可: the fewer the better. Results with an unknown count go last. */
export const kaCount = (r: Pick<TaikoRecord, "ka" | "fuka">) =>
  r.ka === null || r.fuka === null ? Infinity : r.ka + 2 * r.fuka;

/** "8" = 8 可, "12(1)" = 12 可 and 1 不可. */
export const kaLabel = (r: Pick<TaikoRecord, "ka" | "fuka">) =>
  `${r.ka ?? "?"}${r.fuka === 0 ? "" : `(${r.fuka ?? "?"})`}`;

/** Whether no result of a chart is a clear; one where it is not known counts as a clear. */
export const notCleared = (results: Pick<TaikoRecord, "cleared">[]) =>
  results.length > 0 && results.every((r) => r.cleared === false);

/** Of the results of a chart, best first. Gold = 全良, red = no full combo in any of them, faint red = not cleared yet. */
export const kaColor = (results: Pick<TaikoRecord, "ka" | "fuka" | "cleared">[]) =>
  notCleared(results) ? "text-red-600/30 dark:text-red-500/30" : clearedColor(results);

/** The best one is not always the one with the full combo: 8 可 and 1 不可 is before 12 可. */
const clearedColor = (results: Pick<TaikoRecord, "ka" | "fuka">[]) => {
  const best = results[0];
  if (best.ka === 0 && best.fuka === 0) return "text-yellow-500 dark:text-yellow-400";
  return best.fuka && !results.some((r) => r.fuka === 0) ? "text-red-600 dark:text-red-500" : "";
};

const byKa = (a: TaikoRecord, b: TaikoRecord) => {
  const [x, y] = [kaCount(a), kaCount(b)];
  return x === y ? b.score - a.score : x < y ? -1 : 1;
};

/** Tells charts apart. Also saved, as the chart of a play time. */
export const chartKey = (title: string, difficulty: string | null) => `${titleKey(title)}|${difficulty}`;

/** Finds the results of a chart, best first. */
export function chartResults(records: TaikoRecord[]) {
  const results = new Map(groupRecords(records).map((g) => [chartKey(g[0].title, g[0].difficulty), g]));
  return (title: string, difficulty: string) => results.get(chartKey(title, difficulty));
}

/** Results of the same song and difficulty together, each best first; the groups stay in the order given. */
export function groupRecords(records: TaikoRecord[]): TaikoRecord[][] {
  const groups = new Map<string, TaikoRecord[]>();
  for (const r of records) {
    const key = chartKey(r.title, r.difficulty);
    const group = groups.get(key);
    if (group) group.push(r);
    else groups.set(key, [r]);
  }
  return [...groups.values()].map((g) => g.sort(byKa));
}

/** "7*2" = two results with 7 可. same: one of sameCounts. */
export const sameLabel = (same: TaikoRecord[]) => kaLabel(same[0]) + (same.length > 1 ? `*${same.length}` : "");

/** The results of one song with the same 可 and 不可 together, in the order given; newest first within them. */
export function sameCounts(group: TaikoRecord[]): TaikoRecord[][] {
  const same = new Map<string, TaikoRecord[]>();
  for (const r of group) same.set(kaLabel(r), [...(same.get(kaLabel(r)) ?? []), r]);
  return [...same.values()].map((s) => s.sort((a, b) => b.played_at.localeCompare(a.played_at)));
}
