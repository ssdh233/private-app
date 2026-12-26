// Song data of /taiko (BPM and ★ of おに / おに（裏）) from the song tables of the 太鼓の達人譜面とか Wiki.
//
//   node --experimental-strip-types scripts/taiko-songs.mjs table.html [more.html …]
//
// Each file holds the HTML of one or more tables, one per genre (copied from the page). A genre in the files
// replaces that genre in src/app/taiko/songs.json; the others stay.
import { readFileSync, writeFileSync } from "node:fs";
import { GENRES } from "../src/app/taiko/genres.ts";

const OUT = new URL("../src/app/taiko/songs.json", import.meta.url);

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const text = (html) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
      dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all),
    )
    .trim();

function level(cell) {
  const s = text(cell);
  if (s === "-") return null;
  const n = Number(/^★×(\d+)/.exec(s)?.[1]);
  if (!(n >= 1 && n <= 10)) throw new Error(`Unknown ★: ${s}`);
  return n;
}

/** "141※" → "141" (※ points to a note on the page), "114-119" stays. */
function bpm(cell) {
  const s = text(cell).replace(/※/g, "");
  if (!/^\d+(\.\d+)?(-\d+(\.\d+)?)?$/.test(s)) throw new Error(`Unknown BPM: ${s}`);
  return s;
}

/** The first cell: "DL" = DLC, "隠" = hidden until unlocked, "*1" = a footnote (added by an update). */
function labels(cell) {
  const s = text(cell).replace(/^\*\d+$/, "");
  if (!["", "DL", "隠"].includes(s)) throw new Error(`Unknown label: ${s}`);
  return { dlc: s === "DL", hidden: s === "隠" };
}

function readTable(table) {
  const heading = text(/<th\b[^>]*>(.*?)<\/th>/s.exec(table)?.[1] ?? "");
  const genre = GENRES.find((g) => g === heading);
  if (!genre) throw new Error(`Unknown genre: ${heading}`);
  const body = /<tbody>(.*)<\/tbody>/s.exec(table)[1];
  const songs = [...body.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map(([, row]) => {
    const cells = [...row.matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)].map((m) => m[1]);
    // The subtitle comes after the first <strong>.
    const title = text(/<strong>(.*?)<\/strong>/s.exec(cells[1] ?? "")?.[1] ?? "");
    if (cells.length !== 8 || !title) throw new Error(`Unknown row: ${text(row)}`);
    try {
      return {
        title,
        bpm: bpm(cells[2]),
        oni: level(cells[6]),
        ura: level(cells[7]),
        ...labels(cells[0]),
        // Songs taken out of the game are pink.
        deleted: /background-color:\s*pink/.test(row),
      };
    } catch (e) {
      throw new Error(`${title}: ${e.message}`);
    }
  });
  return [genre, songs];
}

let data = {};
try {
  data = JSON.parse(readFileSync(OUT, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
for (const file of process.argv.slice(2))
  for (const [table] of readFileSync(file, "utf8").matchAll(/<table\b.*?<\/table>/gs)) {
    const [genre, songs] = readTable(table);
    data[genre] = songs;
    console.log(`${genre}: ${songs.length}`);
  }

// One song per line, so that changes are easy to see.
const genres = GENRES.filter((g) => data[g]).map(
  (g) => `  ${JSON.stringify(g)}: [\n${data[g].map((s) => `    ${JSON.stringify(s)}`).join(",\n")}\n  ]`,
);
writeFileSync(OUT, `{\n${genres.join(",\n")}\n}\n`);
