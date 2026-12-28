import { titleKey } from "./group";
import { charts } from "./songs";

/** Titles are searched without full/half width, case, spaces and katakana/hiragana. */
export const loose = (text: string) =>
  titleKey(text).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const pairs = (text: string) => new Set(Array.from({ length: text.length - 1 }, (_, i) => text.slice(i, i + 2)));

/** Every title once. */
const titles = [...new Map(charts.map((c) => [c.title, c.genre]))].map(([title, genre]) => {
  const text = loose(title);
  return { title, genre, text, pairs: pairs(text) };
});

/** How much of the letter pairs two titles must share (0–1) to be similar. */
const SIMILAR = 0.4;

/** Titles that start with the text, then those that contain it, then similar ones: a title may be misread in places. */
export function findTitles(query: string, max: number) {
  const q = loose(query);
  if (!q) return [];
  const own = pairs(q);
  return titles
    .map((t) => {
      if (t.text.startsWith(q)) return { ...t, rank: 3 };
      if (t.text.includes(q)) return { ...t, rank: 2 };
      const shared = [...own].filter((p) => t.pairs.has(p)).length;
      return { ...t, rank: (2 * shared) / (own.size + t.pairs.size || 1) };
    })
    .filter((t) => t.rank >= SIMILAR)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, max);
}
