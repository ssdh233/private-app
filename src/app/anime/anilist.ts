import { type Season, SEASONS } from "./use-anime";

/** One autofill candidate (an AniList entry; each season/movie is its own entry). */
export type Candidate = {
  anilistId: number;
  title: string;
  /** e.g. "TV", "MOVIE" */
  format: string | null;
  thumbnail: string | null;
  genres: string[];
  studio: string | null;
  airedYear: number | null;
  airedSeason: Season | null;
};

const QUERY = `query ($search: String) {
  Page(perPage: 15) {
    media(search: $search, type: ANIME, isAdult: false) {
      id
      title { native romaji }
      synonyms
      format
      season
      seasonYear
      startDate { year month }
      genres
      studios(isMain: true) { nodes { name } }
      coverImage { large }
    }
  }
}`;

type Media = {
  id: number;
  title: { native: string | null; romaji: string | null };
  synonyms: string[];
  format: string | null;
  season: "WINTER" | "SPRING" | "SUMMER" | "FALL" | null;
  seasonYear: number | null;
  startDate: { year: number | null; month: number | null };
  genres: string[];
  studios: { nodes: { name: string }[] };
  coverImage: { large: string | null };
};

const SEASON: Record<NonNullable<Media["season"]>, Season> = {
  WINTER: "冬",
  SPRING: "春",
  SUMMER: "夏",
  FALL: "秋",
};

const GENRE: Record<string, string> = {
  Action: "アクション",
  Adventure: "冒険",
  Comedy: "コメディ",
  Drama: "ドラマ",
  Ecchi: "お色気",
  Fantasy: "ファンタジー",
  Horror: "ホラー",
  "Mahou Shoujo": "魔法少女",
  Mecha: "ロボット",
  Music: "音楽",
  Mystery: "ミステリー",
  Psychological: "サイコ",
  Romance: "恋愛",
  "Sci-Fi": "SF",
  "Slice of Life": "日常",
  Sports: "スポーツ",
  Supernatural: "超常",
  Thriller: "サスペンス",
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

async function search(search: string): Promise<Media[]> {
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { search } }),
  });
  if (!res.ok) throw new Error(`AniList ${res.status}`);
  const json = await res.json();
  return json.data?.Page?.media ?? [];
}

const toCandidate = (m: Media): Candidate => ({
  anilistId: m.id,
  title: m.title.native ?? m.title.romaji ?? "",
  format: m.format,
  thumbnail: m.coverImage.large,
  genres: m.genres.filter((g) => g !== "Hentai").map((g) => GENRE[g] ?? g),
  studio: m.studios.nodes.map((s) => s.name).join("、") || null,
  airedYear: m.seasonYear ?? m.startDate.year,
  airedSeason: m.season
    ? SEASON[m.season]
    : m.startDate.month
      ? monthToSeason(m.startDate.month)
      : null,
});

/**
 * AniList entries for a title + sub, best match first. The title alone finds the
 * series; title + sub (when given) finds the right season, which is ranked first.
 */
export async function findCandidates(title: string, sub: string): Promise<Candidate[]> {
  const [withSub, titleOnly] = await Promise.all([
    sub ? search(`${title} ${sub}`).catch(() => []) : Promise.resolve([]),
    search(title),
  ]);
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
  // Stable sort keeps AniList's relevance order among equal scores.
  return media
    .map((m, i) => ({ m, i, s: score(m) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ m }) => toCandidate(m));
}
