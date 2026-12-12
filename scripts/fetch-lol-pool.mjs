// OP.GG のカウンターページから、MID に出てくる全チャンピオン同士の対面勝率を取得して
// src/app/lol-pool/counters.json に保存する (/lol-pool に同梱するデータ)。
//
//   npm run fetch:lol-pool -- [patch] [tier]
//   例: npm run fetch:lol-pool -- 16.23 platinum_plus
//
// Ahri の対面相手から始めて、見つかった相手を順にたどる (MID で出てくる全員)。
import { writeFile } from "node:fs/promises";
import { REGION, fetchCounters } from "../src/app/lol/opgg.mjs";

const [patch = "16.23", tier = "platinum_plus"] = process.argv.slice(2);
const OUT = new URL("../src/app/lol-pool/counters.json", import.meta.url);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Data Dragon: OP.GG の key (ID の小文字) → { id, en }
const [ddVersion] = await (
  await fetch("https://ddragon.leagueoflegends.com/api/versions.json")
).json();
const { data: dd } = await (
  await fetch(`https://ddragon.leagueoflegends.com/cdn/${ddVersion}/data/en_US/champion.json`)
).json();
const ddByKey = Object.fromEntries(
  Object.values(dd).map((c) => [c.id.toLowerCase(), { id: c.id, en: c.name }])
);

const champions = {};
const matchups = {};
const queue = ["ahri"];
const seen = new Set(queue);

while (queue.length) {
  const key = queue.shift();
  try {
    // fetchCounters は championId(name).toLowerCase() を URL に使うので key をそのまま渡せる
    const data = await fetchCounters("mid", key, { patch, tier });
    matchups[key] = data.matchups;
    for (const [k, ja] of Object.entries(data.names)) {
      champions[k] = { id: ddByKey[k]?.id || k, en: ddByKey[k]?.en || k, ja };
      if (!seen.has(k)) {
        seen.add(k);
        queue.push(k);
      }
    }
    console.log(`${key} ${Object.keys(data.matchups).length} matchups (残り ${queue.length})`);
  } catch (e) {
    console.warn(`skip ${key} (${e.message})`);
  }
  await sleep(800);
}

const out = {
  source: "op.gg",
  patch,
  tier,
  region: REGION,
  role: "mid",
  ddragon: ddVersion,
  fetchedAt: new Date().toISOString(),
  champions: Object.fromEntries(
    Object.entries(champions).sort(([a], [b]) => a.localeCompare(b))
  ),
  // matchups[自分][相手] = [試合数, 自分の勝利数]
  matchups,
};
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${Object.keys(matchups).length} champions to ${OUT.pathname}`);
