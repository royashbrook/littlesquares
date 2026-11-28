// reading the player's photo. it is decoded upright, shrunk at once, and only ever lives in memory:
// never in an image url, never in storage, never sent anywhere. what leaves this file is a small
// square of numbers for the engine.
import type { Raster } from "../engine/types.ts";

/** the photo is shrunk to this before anything else looks at it */
export const LONGEST = 1024;
/** the square the engine gets: comfortably above the biggest working size */
export const CROP = 400;

export interface Crop {
  x: number;
  y: number;
  size: number;
}

/** the photo, upright and small, on a canvas nobody else can see */
export async function readPhoto(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // an older browser without the option still turns phone photos the right way up by itself
    bitmap = await createImageBitmap(file);
  }
  try {
    const k = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bitmap.width * k));
    c.height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = c.getContext("2d");
    if (!ctx) throw Error("no canvas");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    return c;
  } finally {
    bitmap.close();
  }
}

export const startCrop = (src: HTMLCanvasElement): Crop => {
  const size = Math.min(src.width, src.height);
  return { x: (src.width - size) / 2, y: (src.height - size) / 2, size };
};

export function clampCrop(src: HTMLCanvasElement, c: Crop): Crop {
  const size = Math.max(16, Math.min(c.size, src.width, src.height));
  return { size, x: Math.min(src.width - size, Math.max(0, c.x)), y: Math.min(src.height - size, Math.max(0, c.y)) };
}

export function cropRaster(src: HTMLCanvasElement, c: Crop): Raster {
  const out = document.createElement("canvas");
  out.width = out.height = CROP;
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, c.x, c.y, c.size, c.size, 0, 0, CROP, CROP);
  const data = ctx.getImageData(0, 0, CROP, CROP).data;
  out.width = out.height = 0;
  return { width: CROP, height: CROP, data };
}

/** lets go of a canvas's pixels */
export function drop(c: HTMLCanvasElement | null | undefined) {
  if (c) c.width = c.height = 0;
}
