import type { TaikoRecord } from "../use-taiko";
import type { Course, Limit } from "./courses";

export type Pass = "gold" | "red" | null;

/** red, gold: the limits; null = not known yet. total: they are for all three songs together. */
type Condition = {
  key: "ryou" | "ka" | "fuka" | "renda";
  label: string;
  unit: "未満" | "以上";
  red: Limit;
  gold: Limit;
  total: boolean;
};

const ALL = [
  { key: "ryou", label: "良", unit: "以上" },
  { key: "ka", label: "可", unit: "未満" },
  { key: "fuka", label: "不可", unit: "未満" },
  { key: "renda", label: "連打", unit: "以上" },
] as const;

/**
 * The limit for one song. One of 可 or 不可 for all songs together becomes a third, rounded up: under 50 is under 17 for
 * each, as 16 three times is still under 50.
 */
function limitOf(limit: Limit | Limit[], song: number, unit: Condition["unit"]): Limit {
  if (Array.isArray(limit)) return limit[song];
  return limit === null || unit === "以上" ? limit : Math.ceil(limit / 3);
}

/** What a course asks of one of its songs. */
export function songConditions(course: Course, song: number): Condition[] {
  return ALL.flatMap((condition) => {
    const { key, unit } = condition;
    const { red, gold } = { red: course.red[key], gold: course.gold[key] };
    if (red === undefined || gold === undefined) return [];
    return {
      ...condition,
      red: limitOf(red, song, unit),
      gold: limitOf(gold, song, unit),
      total: unit === "以上" && !Array.isArray(red),
    };
  });
}

/**
 * The best pass of one song of a course by the limits for that song. results: of the song; null = not played yet.
 */
export function judgeSong(course: Course, song: number, results: TaikoRecord[] | null): Pass {
  const conditions = songConditions(course, song);
  // 良 for all songs together says nothing about one of them.
  if (!results || conditions.some((c) => c.total)) return null;
  const reaches = (pass: "gold" | "red") =>
    results.some((r) =>
      conditions.every(({ key, unit, [pass]: limit }) => {
        const value = r[key];
        return value !== null && limit !== null && (unit === "未満" ? value < limit : value >= limit);
      }),
    );
  return reaches("gold") ? "gold" : reaches("red") ? "red" : null;
}
