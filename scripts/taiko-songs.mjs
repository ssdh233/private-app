// Song data of /taiko (BPM and ★ of おに / おに（裏）) from the song tables of the 太鼓の達人譜面とか Wiki.
//
//   node --experimental-strip-types scripts/taiko-songs.mjs table.html [more.html …]
//
// Each file holds the HTML of one or more tables, one per genre (copied from the page, or the whole saved page).
// A genre in the files replaces that genre in src/app/taiko/songs.json; the others stay. Tables of the
// 太鼓ミュージックパス (subscription) have one more column and go to src/app/taiko/pass-songs.json.
import { readFileSync, writeFileSync } from "node:fs";
import { GENRES } from "../src/app/taiko/genres.ts";
import { titleKey } from "../src/app/taiko/group.ts";

const OUT = new URL("../src/app/taiko/songs.json", import.meta.url);
const PASS_OUT = new URL("../src/app/taiko/pass-songs.json", import.meta.url);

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

/** The first two cells of a pass table: when the song or its 裏譜面 was added; "NEW", "◎" = also sold on its own. */
function checkPassLabels(date, label) {
  if (!/^(\d+\/\d+\/\d+)?((\d+\/\d+\/\d+)?裏譜面追加)?$/.test(text(date).replace(/\s/g, "")) || !["", "NEW", "◎"].includes(text(label)))
    throw new Error(`Unknown label: ${text(date)} ${text(label)}`);
}

/** Versions by other singers have the same title, BPM and ★: one song is enough. */
function mergeVersions(songs) {
  const byTitle = new Map();
  for (const song of songs) {
    const same = byTitle.get(titleKey(song.title));
    if (!same) byTitle.set(titleKey(song.title), song);
    else if (same.bpm !== song.bpm || same.oni !== song.oni || same.ura !== song.ura)
      throw new Error(`Different songs with the same title: ${song.title}`);
  }
  return [...byTitle.values()];
}

function readTable(table) {
  const heading = text(/<th\b[^>]*>(.*?)<\/th>/s.exec(table)?.[1] ?? "");
  const genre = GENRES.find((g) => g === heading);
  if (!genre) throw new Error(`Unknown genre: ${heading}`);
  const body = /<tbody\b[^>]*>(.*)<\/tbody>/s.exec(table)[1];
  const pass = /<tr\b[^>]*>(.*?)<\/tr>/s.exec(body)[1].match(/<td\b/g).length === 9;
  const songs = [...body.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map(([, row]) => {
    const cells = [...row.matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)].map((m) => m[1]);
    const date = pass ? cells.shift() : null;
    // The subtitle comes after the first <strong>.
    const title = text(/<strong>(.*?)<\/strong>/s.exec(cells[1] ?? "")?.[1] ?? "");
    if (cells.length !== 8 || !title) throw new Error(`Unknown row: ${text(row)}`);
    try {
      const song = { title, bpm: bpm(cells[2]), oni: level(cells[6]), ura: level(cells[7]) };
      if (pass) {
        checkPassLabels(date, cells[0]);
        // Gray = no longer playable; not seen yet.
        if (/background-color/.test(row)) throw new Error("Unknown color");
        return song;
      }
      // Songs taken out of the game are pink.
      return { ...song, ...labels(cells[0]), deleted: /background-color:\s*pink/.test(row) };
    } catch (e) {
      throw new Error(`${title}: ${e.message}`);
    }
  });
  return { genre, pass, songs: pass ? mergeVersions(songs) : songs };
}

function load(url) {
  try {
    return JSON.parse(readFileSync(url, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return {};
  }
}

// One song per line, so that changes are easy to see.
function save(url, data) {
  const genres = GENRES.filter((g) => data[g]).map(
    (g) => `  ${JSON.stringify(g)}: [\n${data[g].map((s) => `    ${JSON.stringify(s)}`).join(",\n")}\n  ]`,
  );
  writeFileSync(url, `{\n${genres.join(",\n")}\n}\n`);
}

const data = load(OUT);
const passData = load(PASS_OUT);
for (const file of process.argv.slice(2))
  for (const [table] of readFileSync(file, "utf8").matchAll(/<table\b.*?<\/table>/gs)) {
    // A whole page has other tables too.
    if (!table.includes("曲名")) continue;
    const { genre, pass, songs } = readTable(table);
    (pass ? passData : data)[genre] = songs;
    console.log(`${genre}${pass ? " (pass)" : ""}: ${songs.length}`);
  }
save(OUT, data);
save(PASS_OUT, passData);
