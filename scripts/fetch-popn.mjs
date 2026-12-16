// Fetch pop'n music chart list from pop-toriaezu.com and save a trimmed copy.
//
//   node scripts/fetch-popn.mjs           # all levels (1-50)
//   node scripts/fetch-popn.mjs --debug   # levels 48-50 only
//
// Output: public/data/popn.json (fetched by /popn at runtime; chart URL = SITE/chart/<chartId>)

import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import kuromoji from "kuromoji";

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

// --- Genre reading (for あいうえお順) -------------------------------------------
const require = createRequire(import.meta.url);
const dicPath = path.join(path.dirname(require.resolve("kuromoji/package.json")), "dict");
const tokenizer = await new Promise((resolve, reject) =>
  kuromoji.builder({ dicPath }).build((err, t) => (err ? reject(err) : resolve(t))),
);

const KANJI = /[一-鿿々]/;
const toHiragana = (s) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Hiragana reading of a genre name. Kanji are read via kuromoji; the rest is kept. */
function reading(text) {
  if (!KANJI.test(text)) return toHiragana(text);
  return toHiragana(
    tokenizer
      .tokenize(text)
      .map((t) => (KANJI.test(t.surface_form) && t.reading ? t.reading : t.surface_form))
      .join(""),
  );
}

const collator = new Intl.Collator("ja");
const KANA_START = /^[ぁ-ゟ]/;
/** Collator order, except "-" sorts after every other character (J-… after JV…). */
function compareReading(a, b) {
  const ia = a.indexOf("-");
  const ib = b.indexOf("-");
  if (ia < 0 && ib < 0) return collator.compare(a, b);
  const k = ia < 0 ? ib : ib < 0 ? ia : Math.min(ia, ib);
  const head = collator.compare(a.slice(0, k), b.slice(0, k));
  if (head) return head;
  const da = a[k] === "-";
  const db = b[k] === "-";
  if (da && db) return compareReading(a.slice(k + 1), b.slice(k + 1));
  return da ? 1 : db ? -1 : collator.compare(a, b);
}
/**
 * あいうえお順 by reading; names starting with kana first, then latin/digits/symbols,
 * with "-" after every other character.
 * Keep in sync with compareSongs in src/app/popn/use-songs.ts (which re-sorts with the
 * user's reading corrections).
 */
function compareGenre(a, b) {
  const ga = KANA_START.test(a.reading) ? 0 : 1;
  const gb = KANA_START.test(b.reading) ? 0 : 1;
  return ga - gb || compareReading(a.reading, b.reading) || collator.compare(a.name, b.name);
}

// --- Fetch & transform --------------------------------------------------------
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
    difficulty: c.difficulty,
    // Some charts have no genre; fall back to the title for ordering.
    reading: reading(c.genre || c.title),
  }))
  .sort(
    (a, b) =>
      b.level - a.level ||
      compareGenre(
        { name: a.genre || a.title, reading: a.reading },
        { name: b.genre || b.title, reading: b.reading },
      ),
  );

await mkdir(new URL(".", OUT), { recursive: true });
// One chart per line: compact but still diff/grep friendly.
await writeFile(OUT, "[\n" + songs.map((s) => JSON.stringify(s)).join(",\n") + "\n]\n");

console.log(
  `levels ${MIN_LEVEL}-${MAX_LEVEL}${DEBUG ? " (debug)" : ""}: ${songs.length} charts -> public/data/popn.json`,
);
