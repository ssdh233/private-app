import { callFunction } from "@/lib/call-function";

/** What is read from a result screen; null = not readable. Keep in step with supabase/functions/taiko. */
export type TaikoResult = {
  isResult: boolean;
  title: string | null;
  difficulty: string | null;
  score: number | null;
  ka: number | null;
  fuka: number | null;
  shinuchi: boolean | null;
};

export type Reading = { result: TaikoResult; usage: { input: number; output: number } };

/** Small enough to store many of, large enough to read the digits. */
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.8;

/** Shrinks a photo to a JPEG of at most MAX_EDGE px (EXIF rotation applied). */
export async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("この画像は開けません");
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("画像を縮小できませんでした");
  return blob;
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export const readResult = async (image: Blob) =>
  callFunction<Reading>("taiko", { action: "read", image: await toBase64(image) });
