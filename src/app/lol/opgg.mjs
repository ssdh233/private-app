// OP.GG の対面勝率の取得と解析 (scripts/fetch-lol-counters.mjs と /lol の「勝率更新」で使う)
import { championId, OPGG_POSITION } from "./pool.mjs";

export const REGION = "global";
export const DEFAULT_TIER = "emerald_plus";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export const counterPageUrl = (role, name, { patch = "", tier = DEFAULT_TIER } = {}) => {
  const q = new URLSearchParams({ region: REGION, type: "ranked", tier });
  if (patch) q.set("patch", patch);
  return `https://op.gg/ja/lol/champions/${championId(name).toLowerCase()}/counters/${
    OPGG_POSITION[role]
  }?${q}`;
};

// ページに埋め込まれた RSC ペイロードから対面リスト ("data":[{"play":...}]) を取り出す
export function extractMatchups(html) {
  const t = html.replace(/\\"/g, '"');
  const lists = [];
  const re = /"data":\[\{"play"/g;
  let m;
  while ((m = re.exec(t))) {
    const start = m.index + '"data":'.length;
    let depth = 0;
    let end = start;
    for (; end < t.length; end++) {
      if (t[end] === "[") depth++;
      else if (t[end] === "]" && --depth === 0) break;
    }
    try {
      lists.push(JSON.parse(t.slice(start, end + 1)));
    } catch {}
  }
  // 一番長いリストが全対面
  return lists.sort((a, b) => b.length - a.length)[0] || [];
}

// 1チャンピオン分を取得する。
// 戻り値: { patch, matchups: { key: [play, win] }, names: { key: 日本語名 } }
export async function fetchCounters(role, name, opts = {}) {
  const res = await fetch(counterPageUrl(role, name, opts), {
    headers: { "User-Agent": UA },
  });
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  const html = await res.text();
  const list = extractMatchups(html);
  if (!list.length) throw new Error("対面データが見つかりません");
  return {
    patch:
      opts.patch ||
      html.match(/meta\/images\/lol\/(\d+\.\d+)\.\d+\/champion/)?.[1] ||
      "",
    matchups: Object.fromEntries(
      list.map((x) => [x.champion.key, [x.play, x.win]])
    ),
    names: Object.fromEntries(list.map((x) => [x.champion.key, x.champion.name])),
  };
}

// 英語名は Data Dragon から (OP.GG の key = チャンピオン ID の小文字)
export async function fetchEnglishNames() {
  const [version] = await (
    await fetch("https://ddragon.leagueoflegends.com/api/versions.json")
  ).json();
  const { data } = await (
    await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`
    )
  ).json();
  return Object.fromEntries(
    Object.values(data).map((c) => [c.id.toLowerCase(), c.name])
  );
}

// ブラウザから直接取れる OP.GG の API (CORS 可) で、POOL 全員の対面勝率を取る。
// 戻り値は counters.json と同じ形。onProgress(done, total) で進捗を返す
const CHAMPION_API = "https://lol-api-champion.op.gg/api";

export async function fetchAllCountersFromApi(pool, { tier = DEFAULT_TIER, onProgress } = {}) {
  const [version] = await (
    await fetch("https://ddragon.leagueoflegends.com/api/versions.json")
  ).json();
  const dd = (lang) =>
    fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/${lang}/champion.json`)
      .then((r) => r.json())
      .then((j) => Object.values(j.data));
  const [en, ja] = await Promise.all([dd("en_US"), dd("ja_JP")]);
  const jaName = Object.fromEntries(ja.map((c) => [c.id, c.name]));
  // Riot の数値 ID → OP.GG の key (チャンピオン ID の小文字)
  const byNum = Object.fromEntries(
    en.map((c) => [c.key, { k: c.id.toLowerCase(), id: c.id, en: c.name }])
  );
  const numOf = Object.fromEntries(en.map((c) => [c.id, c.key]));

  const jobs = Object.entries(pool).flatMap(([role, names]) =>
    names.map((name) => ({ role, name }))
  );
  const champions = {};
  const matchups = {};
  let patch = "";
  let done = 0;
  const run = async ({ role, name }) => {
    const num = numOf[championId(name)];
    const q = new URLSearchParams({ tier });
    const res = await fetch(
      `${CHAMPION_API}/${REGION}/champions/ranked/${num}/${OPGG_POSITION[role]}?${q}`
    );
    if (!res.ok) throw new Error(`${name}: OP.GG HTTP ${res.status}`);
    const { data } = await res.json();
    patch ||= data.trends?.win?.[0]?.version || "";
    const m = {};
    for (const { champion_id, play, win } of data.counters || []) {
      const c = byNum[champion_id];
      if (!c) continue;
      m[c.k] = [play, win];
      champions[c.k] = { en: c.en, ja: jaName[c.id] || c.en };
    }
    matchups[`${role}:${name}`] = m;
    onProgress?.(++done, jobs.length);
  };
  // 同時に4件ずつ
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await run(queue.shift());
    })
  );
  return {
    source: "op.gg",
    patch: patch || version.split(".").slice(0, 2).join("."),
    tier,
    region: REGION,
    fetchedAt: new Date().toISOString(),
    champions: Object.fromEntries(
      Object.entries(champions).sort(([a], [b]) => a.localeCompare(b))
    ),
    matchups: Object.fromEntries(jobs.map(({ role, name }) => [`${role}:${name}`, matchups[`${role}:${name}`]])),
  };
}
