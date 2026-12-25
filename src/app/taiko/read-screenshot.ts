import type { Worker } from "tesseract.js";
import { GAME_H, GAME_W, gameRects, type Numbers, type Pixels, recognize, type Samples, titleMask } from "./recognize";
import samplesJson from "./samples.json";

const samples = samplesJson as Samples;

export type Reading = Numbers & { title: string };
/** image = the game screen alone, small enough to store many of. */
export type Screenshot = { image: Blob; reading: Reading };

const IMAGE_W = 1280;
const JPEG_QUALITY = 0.8;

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

async function readTitle(game: Pixels) {
  const mask = titleMask(game);
  const { canvas, ctx } = newCanvas(mask.width, mask.height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(mask.data), mask.width, mask.height), 0, 0);
  const { data } = await (await ocrWorker()).recognize(canvas);
  // The OCR puts spaces between Japanese characters; keep only those next to Latin ones.
  return data.text.trim().replace(/(?<=[^\x00-\x7f])\s+(?=[^\x00-\x7f])/g, "");
}

/** null = no result screen in the picture. */
export async function readScreenshot(file: Blob): Promise<Screenshot | null> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("この画像は開けません");
  });
  try {
    for (const r of gameRects(bitmap.width, bitmap.height)) {
      const { canvas, ctx } = newCanvas(GAME_W, GAME_H);
      ctx.drawImage(bitmap, r.x, r.y, r.w, r.h, 0, 0, GAME_W, GAME_H);
      const game = ctx.getImageData(0, 0, GAME_W, GAME_H);
      const numbers = recognize(game, samples);
      if (numbers.score === null && numbers.ka === null && numbers.fuka === null) continue;

      const small = newCanvas(IMAGE_W, (IMAGE_W * GAME_H) / GAME_W);
      small.ctx.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height);
      const image = await new Promise<Blob | null>((ok) => small.canvas.toBlob(ok, "image/jpeg", JPEG_QUALITY));
      if (!image) throw new Error("画像を縮小できませんでした");
      return { image, reading: { ...numbers, title: await readTitle(game) } };
    }
    return null;
  } finally {
    bitmap.close();
  }
}
