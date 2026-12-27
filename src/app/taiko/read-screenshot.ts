import type { Worker } from "tesseract.js";
import { matchGenre } from "./genres";
import {
  GAME_H,
  GAME_W,
  gameRects,
  GENRE,
  type Numbers,
  type Pixels,
  recognize,
  recognizeSelect,
  type Rect,
  type Samples,
  SELECT_GENRE,
  SELECT_TITLE,
  textMask,
  TITLE,
} from "./recognize";
import samplesJson from "./samples.json";

const samples = samplesJson as Samples;

export type Reading = Numbers & { title: string; genre: string | null };
/** image = the game screen alone, small enough to store many of. best = a 自己ベスト of the 選曲 screen, not a result. */
export type Screenshot = { image: Blob; reading: Reading; best: boolean };

const IMAGE_W = 1280;
const JPEG_QUALITY = 0.8;
/** The title of the 選曲 screen is white on cream, whose blue is 230. */
const SELECT_TITLE_MIN = 243;

let ocr: Promise<Worker> | null = null;
/** Runs in the browser; only the program and its Japanese data (a few MB, then cached) are downloaded. */
function ocrWorker() {
  ocr ??= (async () => {
    const { createWorker, PSM } = await import("tesseract.js");
    const worker = await createWorker("jpn");
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    return worker;
  })();
  ocr.catch(() => (ocr = null)); // try again next time
  return ocr;
}

function newCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** scale: small letters are read better enlarged. */
async function readText(game: Pixels, rect: Rect, scale: number, min?: number) {
  const mask = textMask(game, rect, min);
  const { canvas, ctx } = newCanvas(mask.width, mask.height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(mask.data), mask.width, mask.height), 0, 0);
  const big = newCanvas(mask.width * scale, mask.height * scale);
  big.ctx.drawImage(canvas, 0, 0, big.canvas.width, big.canvas.height);
  const { data } = await (await ocrWorker()).recognize(big.canvas);
  // The OCR puts spaces between Japanese characters; keep only those next to Latin ones.
  return data.text.trim().replace(/(?<=[^\x00-\x7f])\s+(?=[^\x00-\x7f])/g, "");
}

/** null = neither a result nor a 自己ベスト of the 選曲 screen in the picture. */
export async function readScreenshot(file: Blob): Promise<Screenshot | null> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("この画像は開けません");
  });
  try {
    for (const r of gameRects(bitmap.width, bitmap.height)) {
      const { canvas, ctx } = newCanvas(GAME_W, GAME_H);
      ctx.drawImage(bitmap, r.x, r.y, r.w, r.h, 0, 0, GAME_W, GAME_H);
      const game = ctx.getImageData(0, 0, GAME_W, GAME_H);
      const select = recognizeSelect(game, samples);
      const numbers = select ?? recognize(game, samples);
      if (numbers.score === null && numbers.ka === null && numbers.fuka === null) continue;

      const small = newCanvas(IMAGE_W, (IMAGE_W * GAME_H) / GAME_W);
      small.ctx.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height);
      const image = await new Promise<Blob | null>((ok) => small.canvas.toBlob(ok, "image/jpeg", JPEG_QUALITY));
      if (!image) throw new Error("画像を縮小できませんでした");
      const title = select
        ? await readText(game, SELECT_TITLE, 1, SELECT_TITLE_MIN)
        : await readText(game, TITLE, 1);
      const genre = matchGenre(await readText(game, select ? SELECT_GENRE : GENRE, 3));
      return { image, reading: { ...numbers, title, genre }, best: select !== null };
    }
    return null;
  } finally {
    bitmap.close();
  }
}
