import { titleKey } from "./group";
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
};

/** Made by scripts/taiko-songs.mjs; new songs are missing until it is run again. */
const songs = new Map<string, Song & { genre: string }>();
for (const [genre, list] of Object.entries(songsJson as Record<string, Song[]>))
  for (const song of list) if (!songs.has(titleKey(song.title))) songs.set(titleKey(song.title), { ...song, genre });

export const songBpm = (title: string) => songs.get(titleKey(title))?.bpm ?? null;

/** Only おに and おに（裏） are known. */
export function songLevel(title: string, difficulty: string | null) {
  const song = songs.get(titleKey(title));
  return (difficulty === "おに" ? song?.oni : difficulty === "おに（裏）" ? song?.ura : null) ?? null;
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
};

export const charts: Chart[] = [...songs].flatMap(([key, { title, genre, bpm, oni, ura, dlc, hidden, deleted }]) =>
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
        },
  ),
);

/** BPM bins centered on multiples of 10: 175–184 → 180. */
export const bpmBin = (bpm: number) => Math.floor((bpm + 5) / 10) * 10;
