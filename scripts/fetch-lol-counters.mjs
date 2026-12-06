// OP.GG のカウンターページから、POOL の全チャンピオンの対面勝率を取得して
// src/app/lol/counters.json に保存する (ページに同梱する初期データ)。
//
//   npm run fetch:lol -- [patch] [tier]
//   例: npm run fetch:lol -- 16.23 emerald_plus
//
// patch を省略すると OP.GG の最新パッチになる。
import { writeFile } from "node:fs/promises";
import { POOL } from "../src/app/lol/pool.mjs";
import {
  DEFAULT_TIER,
  REGION,
  fetchCounters,
  fetchEnglishNames,
} from "../src/app/lol/opgg.mjs";

const [patch = "", tier = DEFAULT_TIER] = process.argv.slice(2);
const OUT = new URL("../src/app/lol/counters.json", import.meta.url);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const en = await fetchEnglishNames();
const champions = {};
const matchups = {};
let detectedPatch = patch;

for (const [role, names] of Object.entries(POOL)) {
  for (const name of names) {
    try {
      const data = await fetchCounters(role, name, { patch, tier });
      detectedPatch ||= data.patch;
      matchups[`${role}:${name}`] = data.matchups;
      for (const [k, ja] of Object.entries(data.names))
        champions[k] = { en: en[k] || k, ja };
      console.log(`${role}:${name} ${Object.keys(data.matchups).length} matchups`);
    } catch (e) {
      console.warn(`skip ${role}:${name} (${e.message})`);
    }
    await sleep(1000);
  }
}

const out = {
  source: "op.gg",
  patch: detectedPatch,
  tier,
  region: REGION,
  fetchedAt: new Date().toISOString(),
  champions: Object.fromEntries(
    Object.entries(champions).sort(([a], [b]) => a.localeCompare(b))
  ),
  matchups,
};
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT.pathname}`);
