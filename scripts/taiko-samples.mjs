// Makes src/app/taiko/samples.json from a result screenshot whose values are known:
//   node --experimental-strip-types scripts/taiko-samples.mjs game.png おに score=961570 ryou=321 ka=27 fuka=0 combo=348 renda=33
// The screenshot must be the game alone (16:9), played with 真打.
// Add another difficulty to the samples:
//   node --experimental-strip-types scripts/taiko-samples.mjs --difficulty game.png おに（裏）
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { DIFFICULTY, digitCells, icon, NUMBERS, SHINUCHI } from "../src/app/taiko/recognize.ts";

const args = process.argv.slice(2);
const addDifficulty = args[0] === "--difficulty";
if (addDifficulty) args.shift();
const [file, difficulty, ...values] = args;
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
  const cells = digitCells(p, NUMBERS[key]);
  if (cells.length !== value.length) throw new Error(`${key}: ${cells.length} digits found, ${value} expected`);
  cells.forEach((px, i) => digits.push({ digit: value[i], px }));
}
const samples = { digits, shinuchi: icon(p, SHINUCHI), difficulties: [{ name: difficulty, px: icon(p, DIFFICULTY) }] };
await writeFile(OUT, JSON.stringify(samples) + "\n");
console.log(`${digits.length} digits: ${[...new Set(digits.map((d) => d.digit))].sort().join("")}`);
