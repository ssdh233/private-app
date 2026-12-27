// Makes src/app/taiko/samples.json from a result screenshot whose values are known:
//   node --experimental-strip-types scripts/taiko-samples.mjs game.png おに score=961570 ryou=321 ka=27 fuka=0 combo=348 renda=33
// The screenshot must be the game alone (16:9), played with 真打.
// Add another difficulty to the samples:
//   node --experimental-strip-types scripts/taiko-samples.mjs --difficulty game.png おに（裏）
// Add the digits of a 選曲 screen (真打) to its samples, those not there yet:
//   node --experimental-strip-types scripts/taiko-samples.mjs --select game.png score=1003600 ryou=332 renda=35
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  DIFFICULTY,
  digitCells,
  icon,
  NUMBERS,
  SELECT_NUMBERS,
  SELECT_SHINUCHI,
  selectDigitCells,
  SHINUCHI,
} from "../src/app/taiko/recognize.ts";

const args = process.argv.slice(2);
const addDifficulty = args[0] === "--difficulty";
const addSelect = args[0] === "--select";
if (addDifficulty || addSelect) args.shift();
const [file, ...rest] = args;
const [difficulty, ...values] = addSelect ? [null, ...rest] : rest;
const OUT = new URL("../src/app/taiko/samples.json", import.meta.url);
const { data, info } = await sharp(file).resize(1920, 1080, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const p = { data, width: info.width, height: info.height };

if (addDifficulty) {
  const samples = JSON.parse(await readFile(OUT, "utf8"));
  samples.difficulties = samples.difficulties.filter((d) => d.name !== difficulty);
  samples.difficulties.push({ name: difficulty, px: icon(p, DIFFICULTY) });
  await writeFile(OUT, JSON.stringify(samples) + "\n");
  console.log(`difficulties: ${samples.difficulties.map((d) => d.name).join(", ")}`);
  process.exit();
}

const digits = [];
for (const [key, value] of values.map((v) => v.split("="))) {
  const cells = addSelect ? selectDigitCells(p, SELECT_NUMBERS[key]) : digitCells(p, NUMBERS[key]);
  if (cells.length !== value.length) throw new Error(`${key}: ${cells.length} digits found, ${value} expected`);
  cells.forEach((px, i) => digits.push({ digit: value[i], px }));
}
const old = JSON.parse(await readFile(OUT, "utf8"));
if (addSelect) {
  const select = old.select ?? { digits: [], shinuchi: icon(p, SELECT_SHINUCHI) };
  for (const d of digits) if (!select.digits.some((k) => k.digit === d.digit)) select.digits.push(d);
  await writeFile(OUT, JSON.stringify({ ...old, select }) + "\n");
  console.log(`選曲 digits: ${select.digits.map((d) => d.digit).sort().join("")}`);
  process.exit();
}
const samples = {
  digits,
  shinuchi: icon(p, SHINUCHI),
  difficulties: [{ name: difficulty, px: icon(p, DIFFICULTY) }],
  select: old.select,
};
await writeFile(OUT, JSON.stringify(samples) + "\n");
console.log(`${digits.length} digits: ${[...new Set(digits.map((d) => d.digit))].sort().join("")}`);
