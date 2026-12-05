// Fetch pop'n music chart list from pop-toriaezu.com and save a trimmed copy.
//
//   node scripts/fetch-popn.mjs           # all levels (1-50)
//   node scripts/fetch-popn.mjs --debug   # levels 48-50 only
//
// Output: public/data/popn.json (fetched by /popn at runtime; chart URL = SITE/chart/<chartId>)

import { mkdir, writeFile } from "node:fs/promises";

const SITE = "https://pop-toriaezu.com";
const DEBUG = process.argv.includes("--debug");
const [MIN_LEVEL, MAX_LEVEL] = DEBUG ? [48, 50] : [1, 50];
const OUT = new URL("../public/data/popn.json", import.meta.url);

/**
 * Real BPM (the BPM to actually play at):
 * "209"          -> 209
 * "209(104-209)" -> 209   (main BPM before the parentheses)
 * "100-402"      -> 402   (no main BPM given; use the max for now)
 */
function realBpm(raw) {
  const s = raw.trim();
  const main = /^(\d+)(?:\(\d+-\d+\))?$/.exec(s);
  if (main) return Number(main[1]);
  const range = /^(\d+)-(\d+)$/.exec(s);
  if (range) return Math.max(Number(range[1]), Number(range[2]));
  throw new Error(`Unknown BPM format: ${raw}`);
}

const res = await fetch(`${SITE}/data/charts.json`);
if (!res.ok) throw new Error(`charts.json: HTTP ${res.status}`);
const charts = await res.json();

const songs = charts
  .filter((c) => c.level >= MIN_LEVEL && c.level <= MAX_LEVEL)
  .map((c) => ({
    chartId: c.chart_id,
    genre: c.genre,
    title: c.title,
    bpm: c.bpm,
    realBpm: realBpm(c.bpm),
    level: c.level,
  }))
  .sort((a, b) => b.level - a.level || a.genre.localeCompare(b.genre, "ja"));

await mkdir(new URL(".", OUT), { recursive: true });
// One chart per line: compact but still diff/grep friendly.
await writeFile(OUT, "[\n" + songs.map((s) => JSON.stringify(s)).join(",\n") + "\n]\n");

console.log(
  `levels ${MIN_LEVEL}-${MAX_LEVEL}${DEBUG ? " (debug)" : ""}: ${songs.length} charts -> public/data/popn.json`,
);
