// Fetch pop'n music chart list from pop-toriaezu.com and save a trimmed copy.
//
//   node scripts/fetch-popn.mjs           # all levels (1-50)
//   node scripts/fetch-popn.mjs --debug   # levels 48-50 only
//
// Output: src/data/popn.json

import { mkdir, writeFile } from "node:fs/promises";

const SITE = "https://pop-toriaezu.com";
const DEBUG = process.argv.includes("--debug");
const [MIN_LEVEL, MAX_LEVEL] = DEBUG ? [48, 50] : [1, 50];
const OUT = new URL("../src/data/popn.json", import.meta.url);

/**
 * "209"          -> 209
 * "209(104-209)" -> 209   (main BPM before the parentheses)
 * "100-402"      -> "100-402"  (no main BPM given; kept as-is)
 */
function parseBpm(raw) {
  const m = /^(\d+)(?:\(\d+-\d+\))?$/.exec(raw.trim());
  return m ? Number(m[1]) : raw.trim();
}

const res = await fetch(`${SITE}/data/charts.json`);
if (!res.ok) throw new Error(`charts.json: HTTP ${res.status}`);
const charts = await res.json();

const songs = charts
  .filter((c) => c.level >= MIN_LEVEL && c.level <= MAX_LEVEL)
  .map((c) => ({
    genre: c.genre,
    title: c.title,
    bpm: parseBpm(c.bpm),
    level: c.level,
    url: `${SITE}/chart/${encodeURIComponent(c.chart_id)}`,
  }))
  .sort((a, b) => b.level - a.level || a.genre.localeCompare(b.genre, "ja"));

await mkdir(new URL(".", OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(songs, null, 2) + "\n");

const ranges = songs.filter((s) => typeof s.bpm === "string").length;
console.log(
  `levels ${MIN_LEVEL}-${MAX_LEVEL}${DEBUG ? " (debug)" : ""}: ${songs.length} charts` +
    ` (${ranges} with range-only BPM) -> src/data/popn.json`,
);
