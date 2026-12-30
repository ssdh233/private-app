import { type Chart, findChart } from "../songs";
import coursesJson from "./courses.json";

/** A limit; null = not known yet. */
type Limit = number | null;

/** What a pass asks for besides 魂ゲージ 100%, which results do not tell. An array: one limit per song, else for all together. */
type Conditions = {
  /** Fewer than this. */
  ka?: Limit | Limit[];
  /** Fewer than this. */
  fuka: Limit;
  /** At least this. */
  ryou?: Limit;
  /** At least this. */
  renda?: Limit[];
};

type CourseJson = {
  name: string;
  songs: { title: string; ura: boolean; level: number }[];
  red: Conditions;
  gold: Conditions;
};

/** chart: undefined = the song is not in the game. */
export type CourseSong = CourseJson["songs"][number] & { chart: Chart | undefined };
/** songKa: the limits of 可 of each song; null = the course has no condition for 可. */
export type Course = Omit<CourseJson, "songs"> & { songs: CourseSong[]; songKa: { red: Limit[]; gold: Limit[] } | null };

/** Limits for all songs together become a third for each, rounded down; at least 1, as fewer than 0 is impossible. */
function perSong(limit: Limit | Limit[]): Limit[] {
  if (Array.isArray(limit)) return limit;
  const third = limit === null ? null : Math.max(1, Math.floor(limit / 3));
  return [third, third, third];
}

const songKa = ({ red, gold }: CourseJson): Course["songKa"] =>
  red.ka === undefined || gold.ka === undefined ? null : { red: perSong(red.ka), gold: perSong(gold.ka) };

/** Made by scripts/taiko-dan.mjs; the newest course first. */
export const RANKS = (coursesJson as { rank: string; courses: CourseJson[] }[]).map(({ rank, courses }) => ({
  rank,
  courses: courses
    .map((c): Course => ({
      ...c,
      songs: c.songs.map((s) => ({ ...s, chart: findChart(s.title, s.ura) })),
      songKa: songKa(c),
    }))
    .reverse(),
}));
