// picture pixels. the puzzle is drawn once at its own size, one canvas pixel per puzzle pixel, and
// only the pixels of a spot that changes are written again. the screen scales that small picture up.
import { lightness } from "../engine/color.ts";
import type { Puzzle, RGB } from "../engine/types.ts";

/** where an unpainted spot of the chosen color glows, so a small one can be found */
export const GLOW: RGB = [128, 146, 255];

/** a pale grey per color, lighter for light colors, so the picture shows faintly before it is painted */
export const pales = (p: Puzzle) => p.palette.map((c) => Math.round(226 + (lightness(c) / 100) * 26));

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

/** the whole picture into a canvas at its own size: done means every spot in its color */
export function drawPicture(canvas: HTMLCanvasElement, p: Puzzle, filled: Uint8Array | null) {
  canvas.width = p.w;
  canvas.height = p.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(p.w, p.h);
  const all = filled ?? new Uint8Array(p.regions.length).fill(1);
  paint(img, p, all, -1, pales(p));
  ctx.putImageData(img, 0, 0);
}

/** our own art, faded, for a built-in nobody has started */
export function drawFaded(canvas: HTMLCanvasElement, p: Puzzle) {
  canvas.width = p.w;
  canvas.height = p.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(p.w, p.h);
  for (let i = 0; i < p.w * p.h; i++) {
    const c = p.palette[p.labels[i]], o = i * 4;
    for (let k = 0; k < 3; k++) img.data[o + k] = Math.round(c[k] * 0.45 + 255 * 0.55);
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
