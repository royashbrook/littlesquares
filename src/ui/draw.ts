// picture pixels. the puzzle is drawn once at its own size, one canvas pixel per puzzle pixel, and
// only the pixels of a spot that changes are written again. the screen scales that small picture up.
import { paleOf, type Thumb } from "../engine/thumb.ts";
import type { Puzzle, RGB } from "../engine/types.ts";

/** where an unpainted spot of the chosen color glows, so a small one can be found */
export const GLOW: RGB = [128, 146, 255];

export const pales = (p: Puzzle) => p.palette.map(paleOf);

export function pixelColor(p: Puzzle, filled: Uint8Array, selected: number, pale: number[], i: number): RGB {
  const c = p.labels[i];
  if (filled[p.regionOf[i]]) return p.palette[c];
  if (c === selected) return GLOW;
  const g = pale[c];
  return [g, g, g];
}

/** writes the pixels in a box (all of them by default) into the image */
export function paint(img: ImageData, p: Puzzle, filled: Uint8Array, selected: number, pale: number[], box: [number, number, number, number] = [0, 0, p.w, p.h], only = -1) {
  const d = img.data;
  for (let y = box[1]; y < box[3]; y++)
    for (let x = box[0]; x < box[2]; x++) {
      const i = y * p.w + x;
      if (only >= 0 && p.regionOf[i] !== only) continue;
      const [r, g, b] = pixelColor(p, filled, selected, pale, i);
      const o = i * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
}

/** a picture with every spot in its color, from the labels alone: the finished look */
export function drawLabels(canvas: HTMLCanvasElement, p: { w: number; h: number; palette: RGB[]; labels: Uint8Array }) {
  canvas.width = p.w;
  canvas.height = p.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(p.w, p.h);
  for (let i = 0; i < p.w * p.h; i++) {
    const c = p.palette[p.labels[i]], o = i * 4;
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

export function drawThumb(canvas: HTMLCanvasElement, t: Thumb) {
  canvas.width = t.w;
  canvas.height = t.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(t.w, t.h);
  img.data.set(t.data);
  ctx.putImageData(img, 0, 0);
}
