import { type Chart, findChart } from "../songs";
import coursesJson from "./courses.json";

/** A limit; null = not known yet. */
export type Limit = number | null;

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
    .map((c): Course => ({
      ...c,
      songs: c.songs.map((s) => ({ ...s, chart: findChart(s.title, s.ura) })),
    }))
    .reverse(),
}));

/** Tells the songs of courses apart, also those not in the game. */
export const songKey = ({ title, ura }: Pick<CourseSong, "title" | "ura">) => `${title}|${ura}`;

/** The versions of the game, newest first: 十段 has a course in each. */
const VERSIONS = RANKS[0].courses.map((c) => c.name.replace(RANKS[0].rank, ""));

/** Every course, newest first; within a version the highest rank first. */
const COURSES = VERSIONS.flatMap((version) =>
  RANKS.toReversed().flatMap(({ rank, courses }) =>
    courses.filter((c) => c.name.startsWith(`${version}${rank}`)).map((course) => ({ rank, course })),
  ),
);

/** rank: of the newest course with the song. uses: every course with it, of any rank, newest first; index: its place there. */
type DanSong = { song: CourseSong; rank: string; uses: { course: Course; index: number }[] };

const songs = new Map<string, DanSong>();
for (const { rank, course } of COURSES)
  course.songs.forEach((song, index) => {
    const known = songs.get(songKey(song));
    if (known) known.uses.push({ course, index });
    else songs.set(songKey(song), { song, rank, uses: [{ course, index }] });
  });

/** Every song once, those in the most courses first, then those in the newest. */
export const SONGS = [...songs.values()].sort((a, b) => b.uses.length - a.uses.length);
