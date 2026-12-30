// The 段位道場 courses of /taiko (十段 and above) from the pages 段位道場/過去バージョン(段位別) of the 太鼓の達人譜面とか Wiki.
//
//   node scripts/taiko-dan.mjs page.html [more.html …]
//
// Writes src/app/taiko/dan/courses.json anew: give it all the saved pages (六段～十段 and 玄人～達人).
import { readFileSync, writeFileSync } from "node:fs";
import { text } from "./taiko-html.mjs";

const OUT = new URL("../src/app/taiko/dan/courses.json", import.meta.url);
const RANKS = ["十段", "玄人", "名人", "超人", "達人"];

const lines = (cell) =>
  cell
    .split(/<br\b[^>]*>/)
    .map(text)
    .filter(Boolean);

/** "Xa(裏)※": ※ points to a note on the page. These pages have another hyphen than the song tables. */
function song(title, level) {
  const name = title.replace(/\s*※$/, "").replaceAll("\u2010", "-");
  const stars = Number(/★×(\d+)$/.exec(level)?.[1]);
  if (!name || !stars) throw new Error(`Unknown song: ${title} ${level}`);
  return { title: name.replace(/\(裏\)$/, ""), ura: name.endsWith("(裏)"), level: stars };
}

/** "50未満" → 50, "??未満" → null: not known yet. */
function limit(s, unit) {
  const [, n] = /^(\d+|\?+)(未満|以上)?$/.exec(s) ?? [];
  if (!n || !(s.endsWith(unit) || n === "0")) throw new Error(`Unknown condition: ${s}`);
  return n.startsWith("?") ? null : Number(n);
}

/** AC15: "魂ゲージ100%", "可50未満", "不可8未満" in one cell. */
function oldConditions(cell) {
  const all = {};
  for (const line of lines(cell)) {
    if (/^魂ゲージ100[%％]$/.test(line)) continue;
    const [, name, value] = /^(良|可|不可)(.*)$/.exec(line) ?? [];
    if (!name) throw new Error(`Unknown condition: ${line}`);
    all[{ 良: "ryou", 可: "ka", 不可: "fuka" }[name]] = limit(value, name === "良" ? "以上" : "未満");
  }
  return all;
}

const cellsOf = (row) => [...row.matchAll(/<t[dh]\b([^>]*)>(.*?)<\/t[dh]>/gs)].map((m) => ({ span: m[1], html: m[2] }));

function readTable(table, rank) {
  const rows = [...table.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)].map((m) => cellsOf(m[1]));
  const courses = [];
  rows.forEach((cells, i) => {
    const name = lines(cells[0]?.html ?? "").join("");
    if (!name.includes(rank)) return;
    if (/rowspan="2"/.test(cells[0].span)) {
      // AC15: the songs are in the next row.
      const songs = rows[i + 1].map(({ html }) => song(...lines(html)));
      courses.push({ name, songs, red: oldConditions(cells[5].html), gold: oldConditions(cells[6].html) });
      return;
    }
    // AC16: one row per song; a condition for all three songs together is only in the first of them.
    const three = rows.slice(i + 1, i + 4);
    const songs = three.map((r) => song(text(r[2].html), text(r[3].html)));
    const [red, gold] = [0, 1].map((k) => {
      const at = (cell, unit) => limit(lines(cell.html)[k], unit);
      const [, ka, fuka, renda] = three[0].slice(5);
      return {
        ka: /rowspan="3"/.test(ka.span) ? at(ka, "未満") : [at(ka, "未満"), ...three.slice(1).map((r) => at(r[5], "未満"))],
        fuka: at(fuka, "未満"),
        renda: [at(renda, "以上"), ...three.slice(1).map((r) => at(r.at(-1), "以上"))],
      };
    });
    courses.push({ name, songs, red, gold });
  });
  return courses;
}

const byRank = new Map(RANKS.map((r) => [r, []]));
for (const file of process.argv.slice(2)) {
  // Each rank is a heading with its tables below.
  for (const part of readFileSync(file, "utf8").split(/(?=<h[2-4]\b)/)) {
    const rank = text(/^<h\d\b[^>]*>(.*?)<\/h\d>/s.exec(part)?.[1] ?? "").replace(/\s.*$/s, "");
    if (byRank.has(rank))
      for (const [table] of part.matchAll(/<table\b.*?<\/table>/gs)) byRank.get(rank).push(...readTable(table, rank));
  }
}

// One course per line, so that changes are easy to see.
const ranks = [...byRank].map(([rank, courses]) => {
  if (!courses.length) throw new Error(`No ${rank} in these pages`);
  for (const c of courses) if (c.songs.length !== 3) throw new Error(`${c.name}: ${c.songs.length} songs`);
  console.log(`${rank}: ${courses.length}`);
  return `  { "rank": ${JSON.stringify(rank)}, "courses": [\n${courses.map((c) => `    ${JSON.stringify(c)}`).join(",\n")}\n  ] }`;
});
writeFileSync(OUT, `[\n${ranks.join(",\n")}\n]\n`);
