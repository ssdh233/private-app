import { titleKey } from "./group";
import songsJson from "./songs.json";

/** bpm: "141", or "114-119" when it changes. oni, ura: ★; null = no such chart. deleted: no longer in the game. */
type Song = { title: string; bpm: string; oni: number | null; ura: number | null; dlc: boolean; deleted: boolean };

/** Made by scripts/taiko-songs.mjs; new songs are missing until it is run again. */
const songs = new Map<string, Song>();
for (const song of Object.values(songsJson as Record<string, Song[]>).flat())
  if (!songs.has(titleKey(song.title))) songs.set(titleKey(song.title), song);

export const songBpm = (title: string) => songs.get(titleKey(title))?.bpm ?? null;

/** Only おに and おに（裏） are known. */
export function songLevel(title: string, difficulty: string | null) {
  const song = songs.get(titleKey(title));
  return (difficulty === "おに" ? song?.oni : difficulty === "おに（裏）" ? song?.ura : null) ?? null;
}
