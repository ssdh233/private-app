import type { TaikoRecord } from "../use-taiko";
import type { Course } from "./courses";

export type Pass = "gold" | "red" | null;

/** red, gold: the limits; null = not known yet. total: they are for all three songs together. */
type Condition = {
  key: "ryou" | "ka" | "fuka" | "renda";
  label: string;
  unit: "未満" | "以上";
  red: number | null;
  gold: number | null;
  total: boolean;
};

const ALL = [
  { key: "ryou", label: "良", unit: "以上" },
  { key: "ka", label: "可", unit: "未満" },
  { key: "fuka", label: "不可", unit: "未満" },
  { key: "renda", label: "連打", unit: "以上" },
] as const;

/** What a course asks of one of its songs. */
export function songConditions(course: Course, song: number): Condition[] {
  return ALL.flatMap((condition) => {
    const { key } = condition;
    const limits = key === "ka" && course.songKa ? course.songKa : { red: course.red[key], gold: course.gold[key] };
    const { red, gold } = limits;
    if (red === undefined || gold === undefined) return [];
    return {
      ...condition,
      red: Array.isArray(red) ? red[song] : red,
      gold: Array.isArray(gold) ? gold[song] : gold,
      total: !Array.isArray(red),
    };
  });
}

/**
 * The best pass of one song of a course, as if the others were not there: by the limits for that song, and without using
 * up those for all songs together. results: of the song; null = not played yet.
 */
export function judgeSong(course: Course, song: number, results: TaikoRecord[] | null): Pass {
  // 良 for all songs together says nothing about one of them.
  if (!course.songKa || !results) return null;
  const conditions = songConditions(course, song);
  const reaches = (pass: "gold" | "red") =>
    results.some((r) =>
      conditions.every(({ key, unit, [pass]: limit }) => {
        const value = r[key];
        return value !== null && limit !== null && (unit === "未満" ? value < limit : value >= limit);
      }),
    );
  return reaches("gold") ? "gold" : reaches("red") ? "red" : null;
}
