import { titleKey } from "./group";
import passSongsJson from "./pass-songs.json";
import songsJson from "./songs.json";

/** bpm: "141", or "114-119" when it changes. oni, ura: ★; null = no such chart. */
type Song = {
  title: string;
  bpm: string;
  oni: number | null;
  ura: number | null;
  dlc: boolean;
  /** Has to be unlocked first (隠し曲). */
  hidden: boolean;
  /** No longer in the game. */
  deleted: boolean;
  /** Playable with the 太鼓ミュージックパス (subscription). */
  pass: boolean;
};

/** version: tells it apart from other songs with the same title (e.g. the singer). */
type BaseSong = Omit<Song, "pass"> & { version?: string };
/** ended: no longer in the pass. */
type PassSong = Pick<Song, "title" | "bpm" | "oni" | "ura"> & { version?: string; ended: boolean };
type Entry = Song & { version?: string; genre: string };

/** Made by scripts/taiko-songs.mjs; new songs are missing until it is run again. */
function readSongs() {
  const entries = new Map<string, Entry>();
  const idOf = (s: { title: string; version?: string }) => `${titleKey(s.title)}|${s.version ?? ""}`;
  for (const [genre, list] of Object.entries(songsJson as Record<string, BaseSong[]>))
    for (const song of list) if (!entries.has(idOf(song))) entries.set(idOf(song), { ...song, pass: false, genre });

  const passSongs = Object.entries(passSongsJson as Record<string, PassSong[]>).flatMap(([genre, list]) =>
    list.map((song) => ({ ...song, genre })),
  );
  // Songs still in the pass come first, so that they keep the plain title when another has the same.
  for (const { ended, ...song } of passSongs.sort((a, b) => Number(a.ended) - Number(b.ended))) {
    const known = entries.get(idOf(song));
    if (known && (known.genre === song.genre || (known.bpm === song.bpm && known.oni === song.oni))) {
      known.ura ??= song.ura;
      // Songs that come with the game do not need the pass.
      if (!ended && (known.dlc || known.deleted)) known.pass = true;
    } else
      entries.set(known ? `${idOf(song)}|${song.genre}` : idOf(song), {
        ...song,
        dlc: false,
        hidden: false,
        deleted: ended,
        pass: !ended,
      });
  }
  return [...entries.values()];
}

/** By title. Songs with the same title get their version, or else their genre, after it. */
const songs = new Map<string, Entry>();
/** All titles of the songs with the same title, by each of these titles and by the shared one. */
const versions = new Map<string, string[]>();
for (const same of Map.groupBy(readSongs(), (s) => titleKey(s.title)).values()) {
  for (const song of same) {
    const title = same.length > 1 && song.version ? `${song.title}(${song.version})` : song.title;
    const free = songs.has(titleKey(title)) ? `${title}(${song.genre})` : title;
    songs.set(titleKey(free), { ...song, title: free });
  }
  if (same.length > 1) {
    const titles = [...songs.values()].slice(-same.length).map((s) => s.title);
    for (const title of [same[0].title, ...titles]) versions.set(titleKey(title), titles);
  }
}

/** The titles to choose from when there are several songs with this title. */
export const songVersions = (title: string) => versions.get(titleKey(title)) ?? [];

/** The title as in the song data; title: also a titleKey. */
export const songTitle = (title: string) => songs.get(titleKey(title))?.title ?? null;

export const songBpm = (title: string) => songs.get(titleKey(title))?.bpm ?? null;

/** Only おに and おに（裏） are known. */
export function songLevel(title: string, difficulty: string | null) {
  const song = songs.get(titleKey(title));
  return (difficulty === "おに" ? song?.oni : difficulty === "おに（裏）" ? song?.ura : null) ?? null;
}

/** "表★7" for an おに（裏） chart: the ★ of its おに chart. null for other charts or when it is not known. */
export function omoteLabel(title: string, difficulty: string | null) {
  const level = difficulty === "おに（裏）" ? songLevel(title, "おに") : null;
  return level && `表★${level}`;
}

/** An おに or おに（裏） chart. bpm: the highest when it changes; bpmText: as in the song data. */
export type Chart = {
  id: string;
  title: string;
  genre: string;
  ura: boolean;
  level: number;
  bpm: number;
  bpmText: string;
  dlc: boolean;
  hidden: boolean;
  deleted: boolean;
  pass: boolean;
};

export const charts: Chart[] = [...songs].flatMap(([key, { title, genre, bpm, oni, ura, dlc, hidden, deleted, pass }]) =>
  [oni, ura].flatMap((level, i) =>
    level === null
      ? []
      : {
          id: `${key}|${i ? "ura" : "oni"}`,
          title,
          genre,
          ura: i === 1,
          level,
          bpm: Math.max(...bpm.split("-").map(Number)),
          bpmText: bpm,
          dlc,
          hidden,
          deleted,
          pass,
        },
  ),
);

const byId = new Map(charts.map((c) => [c.id, c]));

export const findChart = (title: string, ura: boolean) => byId.get(`${titleKey(title)}|${ura ? "ura" : "oni"}`);

/** The chart of a result; undefined when it is not おに or おに（裏） of a known song. */
export const chartOf = (title: string, difficulty: string | null) =>
  difficulty === "おに" || difficulty === "おに（裏）" ? findChart(title, difficulty === "おに（裏）") : undefined;

/** BPM bins centered on multiples of 10: 175–184 → 180. */
export const bpmBin = (bpm: number) => Math.floor((bpm + 5) / 10) * 10;
