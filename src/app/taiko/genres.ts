export const GENRES = [
  "ポップス",
  "キッズ",
  "アニメ",
  "ボーカロイド™曲",
  "ゲームミュージック",
  "バラエティ",
  "クラシック",
  "ナムコオリジナル",
];

/** Number of characters to insert, delete or replace. */
function distance(a: string, b: string) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** The genre an OCR result stands for; null when it is not close to any. */
export function matchGenre(text: string): string | null {
  const s = text.replace(/\s/g, "");
  const [best] = GENRES.map((genre) => ({ genre, d: distance(s, genre) / genre.length })).sort((a, b) => a.d - b.d);
  return best.d <= 0.5 ? best.genre : null;
}
