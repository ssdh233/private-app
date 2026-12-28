import { chartKey, groupRecords } from "./group";
import type { TaikoRecord } from "./use-taiko";

/** How many results are asked for at once while looking for the next charts. */
const SCAN = 50;

/** The charts loaded so far, the one played last first. */
export type Pages = {
  /** Results looked through, newest first. */
  scanned: number;
  /** By chartKey, in the order shown. */
  charts: ReadonlySet<string>;
  /** By id; every result of the charts, and maybe some of others. */
  records: ReadonlyMap<string, TaikoRecord>;
  done: boolean;
};

export const NO_PAGES: Pages = { scanned: 0, charts: new Set(), records: new Map(), done: false };

export type Source = {
  /** Results from this one on, newest first; fewer than count = there are no more. */
  newest: (from: number, count: number) => Promise<TaikoRecord[]>;
  /** Every result with one of these titles. */
  withTitles: (titles: string[]) => Promise<TaikoRecord[]>;
};

/** Loads this many more charts, each with all its results: the best one may be much older than the last one. */
export async function loadMore(pages: Pages, count: number, source: Source): Promise<Pages> {
  let { scanned, done } = pages;
  const charts = new Set(pages.charts);
  const records = new Map(pages.records);
  const titles = new Set<string>();
  const wanted = charts.size + count;

  scan: while (!done) {
    const page = await source.newest(scanned, SCAN);
    for (const r of page) {
      const key = chartKey(r.title, r.difficulty);
      if (!charts.has(key)) {
        if (charts.size === wanted) break scan;
        charts.add(key);
        titles.add(r.title);
      }
      records.set(r.id, r);
      scanned++;
    }
    done = page.length < SCAN;
  }

  if (!done && titles.size) for (const r of await source.withTitles([...titles])) records.set(r.id, r);
  return { scanned, charts, records, done };
}

/** The results of each chart, best first. */
export function pageGroups({ charts, records }: Pages): TaikoRecord[][] {
  const groups = new Map(groupRecords([...records.values()]).map((g) => [chartKey(g[0].title, g[0].difficulty), g]));
  return [...charts].map((key) => groups.get(key)!);
}
