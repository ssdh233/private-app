import { kaCount } from "../group";
import type { TaikoRecord } from "../use-taiko";
import type { Course } from "./courses";

export type Pass = "gold" | "red" | null;

type Counts = Pick<TaikoRecord, "ryou" | "ka" | "fuka" | "renda">;
type Key = keyof Counts;

/** red, gold: the limits; null = not known yet, undefined = there is none. value: null = not known. */
export type Cell = { value: number | null; red?: number | null; gold?: number | null; pass: Pass };
/** One condition: a cell per song, and one for all together. */
export type Row = { key: Key; label: string; unit: "未満" | "以上"; songs: Cell[]; total: Cell };

const ROWS = [
  { key: "ryou", label: "良", unit: "以上" },
  { key: "ka", label: "可", unit: "未満" },
  { key: "fuka", label: "不可", unit: "未満" },
  { key: "renda", label: "連打", unit: "以上" },
] as const;

const meets = (value: number | null, limit: number | null | undefined, unit: Row["unit"]) =>
  value !== null && limit != null && (unit === "未満" ? value < limit : value >= limit);

function cell(value: number | null, red: Cell["red"], gold: Cell["gold"], unit: Row["unit"]): Cell {
  return { value, red, gold, pass: meets(value, gold, unit) ? "gold" : meets(value, red, unit) ? "red" : null };
}

const sum = (values: (number | null)[]) =>
  values.reduce((a, b) => (a === null || b === null ? null : a + b), 0);

/** The conditions of a course with these results, one per song; null = none. Songs not in the game are left out. */
export function courseRows(course: Course, results: (Counts | null)[]): Row[] {
  return ROWS.filter(({ key }) => course.red[key] !== undefined).map(({ key, label, unit }) => {
    const { red, gold } = { red: course.red[key], gold: course.gold[key] };
    const values = results.map((r) => r?.[key] ?? null);
    const inGame = values.filter((_, i) => course.songs[i].chart);
    const each =
      key === "ka" ? course.songKa : Array.isArray(red) && Array.isArray(gold) ? { red, gold } : null;
    return {
      key,
      label,
      unit,
      songs: values.map((v, i) =>
        cell(v, each?.red[i], each?.gold[i], unit),
      ),
      total: cell(inGame.length ? sum(inGame) : null, Array.isArray(red) ? undefined : red, Array.isArray(gold) ? undefined : gold, unit),
    };
  });
}

const RANK = { gold: 2, red: 1 };
const rankOf = (pass: Pass) => (pass ? RANK[pass] : 0);

/**
 * The pass that every condition reaches, except those of songs not in the game. A third of the limit of 可 counts only
 * when a song is not in the game; with all of them the real limit, for all together, is enough.
 */
function passOf(course: Course, rows: Row[]): Pass {
  const complete = course.songs.every((s) => s.chart);
  const cells = rows
    .flatMap((r) =>
      complete && r.key === "ka" && !Array.isArray(course.red.ka)
        ? [r.total]
        : [...r.songs.filter((_, i) => course.songs[i].chart), r.total],
    )
    .filter((c) => c.red !== undefined);
  return cells.every((c) => c.pass === "gold") ? "gold" : cells.every((c) => c.pass) ? "red" : null;
}

const atLeastAsGood = (a: Counts, b: Counts) =>
  (a.ka ?? Infinity) <= (b.ka ?? Infinity) &&
  (a.fuka ?? Infinity) <= (b.fuka ?? Infinity) &&
  (a.renda ?? -1) >= (b.renda ?? -1);

/** Without the results that another one beats in everything, so that there are few combinations to try. */
const useful = <T extends Counts>(results: T[]) =>
  results.filter((r, i) => !results.some((o, j) => j !== i && atLeastAsGood(o, r) && (j < i || !atLeastAsGood(r, o))));

/**
 * The 理論値: one saved result for each song, as if they had been played in a row. Of all combinations the one with the
 * highest pass, then with the least 可 and 不可. results: of each song, best first; null = not played yet or not in the
 * game. Songs not in the game are left out, with the limits for all songs together unchanged.
 */
export function judge(course: Course, results: (TaikoRecord[] | null)[]): { pass: Pass; rows: Row[] } {
  const inGame = course.songs.map((s) => !!s.chart);
  if (!inGame.includes(true) || results.some((r, i) => inGame[i] && !r)) {
    return { pass: null, rows: courseRows(course, results.map((r) => r?.[0] ?? null)) };
  }
  let combinations: (TaikoRecord | null)[][] = [[]];
  for (const list of results) {
    const choices = list ? useful(list) : [null];
    combinations = combinations.flatMap((c) => choices.map((r) => [...c, r]));
  }
  return combinations
    .map((combination) => {
      const rows = courseRows(course, combination);
      return { pass: passOf(course, rows), rows, ka: combination.reduce((n, r) => n + (r ? kaCount(r) : 0), 0) };
    })
    .reduce((a, b) => (rankOf(b.pass) > rankOf(a.pass) || (b.pass === a.pass && b.ka < a.ka) ? b : a));
}

/**
 * The best pass of one song of a course, as if the others were not there: by the conditions for that song, and without
 * using up the limits for all songs together. results: of the song; null = not played yet.
 */
export function judgeSong(course: Course, song: number, results: TaikoRecord[] | null): Pass {
  if (!course.songKa) return null;
  const songs = course.songs.map((s, i) => (i === song ? s : { ...s, chart: undefined }));
  return judge({ ...course, songs }, songs.map((_, i) => (i === song ? results : null))).pass;
}
