// OP.GG カウンターページの取得と解析 (scripts/fetch-lol-counters.mjs で使う)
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
