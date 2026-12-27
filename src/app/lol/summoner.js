// OP.GG の戦績・ランクと、チャンピオン情報 (pick / review / blacklist タブで使う)
const REGION = "jp";
export const RIOT_ID = "ssdh233#midp"; // メイン
// review / pick のレーン / blacklist の直近の試合で履歴をまとめるアカウント (メインが先頭)
export const RIOT_IDS = [RIOT_ID, "ssdh233#mid"];
const API = "https://lol-api-summoner.op.gg/api/v3";

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  return res.json();
}

// Riot ID ("name#tag") → { puuid, riotId }。全角の ＃ も受け付ける
export async function fetchSummoner(riotId) {
  const id = riotId.trim().replace(/＃/g, "#");
  if (!/^[^#]+#[^#]+$/.test(id)) throw new Error("Riot ID は 名前#タグ の形で入れてください");
  const { data } = await getJson(
    `${API}/${REGION}/summoners?riot_id=${encodeURIComponent(id)}&hl=ja_JP`
  );
  const s = data?.[0];
  if (!s?.puuid) throw new Error(`${id} が見つかりません`);
  return { puuid: s.puuid, riotId: `${s.game_name}#${s.tagline}` };
}

export async function fetchPuuid(riotId = RIOT_ID) {
  return (await fetchSummoner(riotId)).puuid;
}

// その時点のランクの記録 (blacklist で使う)。今シーズンのソロランクの最高・現在のランクと試合数
// ランクは { tier, division, lp } (ランクなしは null)
export async function fetchProfile(puuid) {
  const { data: s } = await getJson(`${API}/${REGION}/summoners/${puuid}?hl=ja_JP`);
  const rank = (t) => (t?.tier ? { tier: t.tier, division: t.division, lp: t.lp ?? 0 } : null);
  const solo = s.league_stats?.find((l) => l.game_type === "SOLORANKED");
  const high = s.current_season_high_tiers?.rank_entries?.find(
    (e) => e.game_type === "SOLORANKED"
  )?.high_rank_info;
  return {
    at: new Date().toISOString(),
    riotId: `${s.game_name}#${s.tagline}`,
    season: s.current_season_high_tiers?.season_id ?? null,
    level: s.level ?? null,
    high: rank(high),
    current: rank(solo?.tier_info),
    games: solo?.match_record?.play ?? 0,
    win: solo?.match_record?.win ?? 0,
    lose: solo?.match_record?.lose ?? 0,
  };
}

// 全アカウントを合わせた直近の試合 (新しい順に limit 試合) の参加者 (自分も me: true で入れる)。blacklist の追加で相手を選ぶ用
export async function fetchRecentPlayers(limit = 3) {
  const lists = await Promise.all(RIOT_IDS.map((id) => fetchRecentPlayersOf(id, limit)));
  return lists
    .flat()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit);
}

async function fetchRecentPlayersOf(riotId, limit) {
  const puuid = await fetchPuuid(riotId);
  const games = await fetchGamePage(puuid, "", limit);
  return games.map((g) => {
    const me = g.participants.find((p) => p.summoner?.puuid === puuid);
    return {
      id: g.id,
      at: g.created_at,
      account: riotId, // 自分のどのアカウントの試合か
      players: g.participants
        .filter((p) => p.summoner?.puuid)
        .map((p) => ({
          me: p === me,
          puuid: p.summoner.puuid,
          riotId: `${p.summoner.game_name}#${p.summoner.tagline}`,
          champ: p.champion_id,
          enemy: !!me && p.team_key !== me.team_key,
        })),
    };
  });
}

// 新しい順に limit 試合 (既定 20)。endedAt (試合の created_at) を渡すとそれより古い試合
export async function fetchGamePage(puuid, endedAt, limit = 20) {
  const q = new URLSearchParams({ limit: String(limit), game_type: "total", hl: "ja_JP" });
  if (endedAt) q.set("ended_at", endedAt);
  const res = await getJson(`${API}/${REGION}/summoners/${puuid}/games?${q}`);
  return res.data || [];
}

// OP.GG に戦績の更新を頼み、終わるまで待つ (OP.GG の「更新」ボタンと同じ)
// 更新中は 200 { data: { finish: false, delay } }、終わった・2分の間隔待ちのときは 202 "Already renewed"
export async function renewSummoner(puuid) {
  const url = `${API}/${REGION}/summoners/${puuid}/renewal`;
  const deadline = Date.now() + 30 * 1000;
  while (Date.now() < deadline) {
    const res = await fetch(url, { method: "POST" });
    if (!res.ok) throw new Error(`OP.GG 更新 HTTP ${res.status}`);
    if (res.status !== 200) return;
    const { data } = await res.json();
    if (!data || data.finish) return;
    await new Promise((r) => setTimeout(r, Math.min(data.delay || 1000, 5000)));
  }
}

// チャンピオン ID (数値) → 英語名と画像 (Data Dragon)
export async function fetchChampions() {
  const [version] = await getJson("https://ddragon.leagueoflegends.com/api/versions.json");
  const { data } = await getJson(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`
  );
  return Object.fromEntries(
    Object.values(data).map((c) => [
      Number(c.key),
      {
        id: c.id, // Data Dragon の ID ("Leblanc" など)。lol pick の名前との対応に使う
        name: c.name,
        img: `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.id}.png`,
      },
    ])
  );
}
