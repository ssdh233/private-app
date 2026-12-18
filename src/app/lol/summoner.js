// OP.GG の自分の戦績と、チャンピオン情報 (lane / review タブで使う)
const REGION = "jp";
export const RIOT_ID = "ssdh233#midp";
const API = "https://lol-api-summoner.op.gg/api/v3";

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  return res.json();
}

export async function fetchPuuid() {
  const { data } = await getJson(
    `${API}/${REGION}/summoners?riot_id=${encodeURIComponent(RIOT_ID)}&hl=ja_JP`
  );
  const puuid = data?.[0]?.puuid;
  if (!puuid) throw new Error(`${RIOT_ID} が見つかりません`);
  return puuid;
}

// 新しい順に20試合。endedAt (試合の created_at) を渡すとそれより古い試合
export async function fetchGamePage(puuid, endedAt) {
  const q = new URLSearchParams({ limit: "20", game_type: "total", hl: "ja_JP" });
  if (endedAt) q.set("ended_at", endedAt);
  const res = await getJson(`${API}/${REGION}/summoners/${puuid}/games?${q}`);
  return res.data || [];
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
