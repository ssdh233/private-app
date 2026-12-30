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
export type Course = Omit<CourseJson, "songs"> & { songs: CourseSong[] };

/** Made by scripts/taiko-dan.mjs; the newest course first. */
export const RANKS = (coursesJson as { rank: string; courses: CourseJson[] }[]).map(({ rank, courses }) => ({
  rank,
  courses: courses
    .map((c): Course => ({ ...c, songs: c.songs.map((s) => ({ ...s, chart: findChart(s.title, s.ura) })) }))
    .reverse(),
}));
