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
};

const QUERY = `query ($search: String) {
  Page(perPage: 25) {
    media(search: $search, type: ANIME, isAdult: false) {
      id
      title { native romaji }
      format
      season
      seasonYear
      startDate { year month day }
      source(version: 3)
      studios(isMain: true) { nodes { name } }
      coverImage { large }
    }
  }
}`;

type Media = {
  id: number;
  title: { native: string | null; romaji: string | null };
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

/** Loose form for matching: width, case, spaces and symbols ignored. */
const loose = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・:：!！?？【】\[\]()（）「」『』〜~\-–—.,、。]/g, "");

/** Thrown when AniList cannot be reached (usually its rate limit: a 429 without CORS headers). */
export class AniListError extends Error {}

/** Results per title for this page session, so the same search is not sent again. */
const cache = new Map<string, Promise<Media[]>>();

/** AniList allows ~30 requests a minute; a 429 comes without CORS headers ("Failed to fetch"). */
function search(title: string): Promise<Media[]> {
  let found = cache.get(title);
  if (!found) {
    found = (async () => {
      let res: Response;
      try {
        res = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query: QUERY, variables: { search: title } }),
        });
      } catch {
        throw new AniListError("AniList に接続できません（利用制限の可能性があります）");
      }
      if (res.status === 429) throw new AniListError("AniList の利用制限中です");
      if (!res.ok) throw new AniListError(`AniList エラー (${res.status})`);
      const json = await res.json();
      return json.data?.Page?.media ?? [];
    })();
    cache.set(title, found);
    // Failures are not cached, so a retry sends the request again.
    found.catch(() => cache.delete(title));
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
 * AniList entries for a title, oldest first: entries of the title's series first,
 * then other hits.
 */
export async function findCandidates(title: string): Promise<Candidate[]> {
  const media = await search(title);
  const ofSeries = (c: Candidate) => (subFor(c, title) !== null ? 0 : 1);
  return media
    .map((m) => ({ c: toCandidate(m), key: startKey(m) }))
    .sort((a, b) => ofSeries(a.c) - ofSeries(b.c) || a.key - b.key)
    .map(({ c }) => c);
}
