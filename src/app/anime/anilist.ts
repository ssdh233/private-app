import { type Season, SEASONS, SOURCES } from "./use-anime";

/** One autofill candidate (an AniList entry; each season/movie is its own entry). */
export type Candidate = {
  anilistId: number;
  /** Japanese title (romaji when there is none) */
  title: string;
  romaji: string | null;
  /** e.g. "TV", "MOVIE" */
  format: string | null;
  thumbnail: string | null;
  /** 分類 */
  source: string | null;
  studio: string | null;
  airedYear: number | null;
  airedSeason: Season | null;
  /** Best match for the typed sub. */
  match?: boolean;
};

// Both searches (title alone, title + sub) in one request: AniList allows ~30 requests a minute.
const QUERY = `query ($title: String, $withSub: String, $hasSub: Boolean!) {
  titleOnly: Page(perPage: 15) {
    media(search: $title, type: ANIME, isAdult: false) { ...m }
  }
  withSub: Page(perPage: 15) @include(if: $hasSub) {
    media(search: $withSub, type: ANIME, isAdult: false) { ...m }
  }
}
fragment m on Media {
      id
      title { native romaji }
      synonyms
      format
      season
      seasonYear
      startDate { year month day }
      source(version: 3)
      studios(isMain: true) { nodes { name } }
      coverImage { large }
}`;

type Media = {
  id: number;
  title: { native: string | null; romaji: string | null };
  synonyms: string[];
  format: string | null;
  season: "WINTER" | "SPRING" | "SUMMER" | "FALL" | null;
  seasonYear: number | null;
  startDate: { year: number | null; month: number | null; day: number | null };
  source: string | null;
  studios: { nodes: { name: string }[] };
  coverImage: { large: string | null };
};

const SEASON: Record<NonNullable<Media["season"]>, Season> = {
  WINTER: "冬",
  SPRING: "春",
  SUMMER: "夏",
  FALL: "秋",
};

/** AniList MediaSource (version 3) -> 分類; anything else is その他. */
const SOURCE: Record<string, (typeof SOURCES)[number]> = {
  ORIGINAL: "オリジナル",
  MANGA: "漫画",
  COMIC: "漫画",
  DOUJINSHI: "漫画",
  WEB_MANGA: "漫画",
  LIGHT_NOVEL: "ラノベ",
  VIDEO_GAME: "ゲーム",
  VISUAL_NOVEL: "ゲーム",
  GAME: "ゲーム",
  NOVEL: "ラノベ", // novels count as ラノベ too
  WEB_NOVEL: "ラノベ",
};

/** Jan–Mar = 冬, Apr–Jun = 春, … (the Japanese broadcast cours). */
const monthToSeason = (m: number): Season => SEASONS[Math.floor((m - 1) / 3)];

const KANJI_DIGITS: Record<string, string> = {
  一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9", 十: "10",
};

/** Loose form for matching: width, case, kanji numerals, spaces and symbols ignored. */
const loose = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[一二三四五六七八九十]/g, (c) => KANJI_DIGITS[c])
    .replace(/[\s・:：!！?？【】\[\]()（）「」『』〜~\-–—.,、。]/g, "");

/** "第2期" / "2nd Season" / "Season 2" -> 2 */
const seasonNumber = (text: string): number | null => {
  const t = loose(text);
  const m =
    t.match(/第(\d+)(?:期|シーズン|部|クール)/) ??
    t.match(/(\d+)(?:期|st|nd|rd|th)/) ??
    t.match(/season(\d+)/) ??
    t.match(/(\d+)$/);
  return m ? Number(m[1]) : null;
};

/** Thrown when AniList cannot be reached (usually its rate limit: a 429 without CORS headers). */
export class AniListError extends Error {}

type Found = { titleOnly: Media[]; withSub: Media[] };

/** Results per title + sub for this page session, so the same search is not sent again. */
const cache = new Map<string, Promise<Found>>();

function search(title: string, sub: string): Promise<Found> {
  const key = `${title}\n${sub}`;
  let found = cache.get(key);
  if (!found) {
    found = (async () => {
      let res: Response;
      try {
        res = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            query: QUERY,
            variables: { title, withSub: `${title} ${sub}`, hasSub: sub !== "" },
          }),
        });
      } catch {
        throw new AniListError("AniList に接続できません（利用制限の可能性があります）");
      }
      if (res.status === 429) throw new AniListError("AniList の利用制限中です");
      if (!res.ok) throw new AniListError(`AniList エラー (${res.status})`);
      const json = await res.json();
      return {
        titleOnly: json.data?.titleOnly?.media ?? [],
        withSub: json.data?.withSub?.media ?? [],
      };
    })();
    cache.set(key, found);
    // Failures are not cached, so a retry sends the request again.
    found.catch(() => cache.delete(key));
  }
  return found;
}

const toCandidate = (m: Media): Candidate => ({
  anilistId: m.id,
  title: m.title.native ?? m.title.romaji ?? "",
  romaji: m.title.romaji,
  format: m.format,
  thumbnail: m.coverImage.large,
  source: m.source ? (SOURCE[m.source] ?? "その他") : null,
  studio: m.studios.nodes.map((s) => s.name).join("、") || null,
  airedYear: m.seasonYear ?? m.startDate.year,
  airedSeason: m.season
    ? SEASON[m.season]
    : m.startDate.month
      ? monthToSeason(m.startDate.month)
      : null,
});

/**
 * The sub implied by a candidate for the typed title: what follows the title in the
 * candidate's name ("進撃の巨人 Season２" for "進撃の巨人" -> "Season2"; "" for the first
 * season). null when the name does not start with the title.
 */
export function subFor(c: Candidate, title: string): string | null {
  const want = loose(title);
  if (!want) return null;
  for (const name of [c.title, c.romaji]) {
    if (!name || !loose(name).startsWith(want)) continue;
    // Shortest prefix of the name that covers the title; the rest is the sub.
    let i = 1;
    while (i < name.length && loose(name.slice(0, i)).length < want.length) i++;
    // Symbols right after it ("！" in "ぼっち・ざ・ろっく！") still belong to the title.
    while (i < name.length && /[!！?？】」』)）\]]/.test(name[i])) i++;
    return name
      .slice(i)
      .normalize("NFKC")
      .replace(/^[\s・:：\-–—】\]）)」』]+/, "")
      .trim();
  }
  return null;
}

/** Start date as a sortable number; unknown dates sort last. */
const startKey = (m: Media) =>
  m.startDate.year === null
    ? Infinity
    : m.startDate.year * 10000 + (m.startDate.month ?? 12) * 100 + (m.startDate.day ?? 31);

/**
 * AniList entries for a title + sub, oldest first: entries of the typed title's series
 * first, then other hits. The entry that best matches the sub (when given) is `match`.
 */
export async function findCandidates(title: string, sub: string): Promise<Candidate[]> {
  const { withSub, titleOnly } = await search(title, sub);
  const seen = new Set<number>();
  const media = [...withSub, ...titleOnly].filter((m) => !seen.has(m.id) && seen.add(m.id));

  const looseSub = loose(sub);
  const wantNo = sub ? seasonNumber(sub) : null;
  const score = (m: Media) => {
    const names = [m.title.native, m.title.romaji, ...m.synonyms].filter((n): n is string => !!n);
    let s = 0;
    if (looseSub && names.some((n) => loose(n).includes(looseSub))) s += 4;
    if (wantNo !== null) {
      const no = names.map(seasonNumber).find((n) => n !== null) ?? 1;
      if (no === wantNo) s += 3;
    } else if (!sub && names.every((n) => seasonNumber(n) === null)) {
      s += 1; // no sub: prefer the first season
    }
    if (m.format === "TV") s += 1;
    return s;
  };
  const scored = media.map((m) => ({ c: toCandidate(m), key: startKey(m), s: score(m) }));
  const best = sub ? Math.max(...scored.map((x) => x.s)) : -1;
  // The first best-scoring one in AniList's relevance order.
  const matchId = best >= 3 ? scored.find((x) => x.s === best)?.c.anilistId : undefined;
  const ofSeries = (c: Candidate) => (subFor(c, title) !== null ? 0 : 1);
  return scored
    .sort((a, b) => ofSeries(a.c) - ofSeries(b.c) || a.key - b.key)
    .map(({ c }) => ({ ...c, match: c.anilistId === matchId }));
}
