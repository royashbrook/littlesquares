// shrink (or grow) a picture by area: every output pixel is the exact average of the source it
// covers, so the result depends only on the numbers in, never on a browser's smoothing.
import type { Raster } from "./types.ts";

/** rgb bytes, three per pixel, with any see-through parts laid on white */
export interface Rgb {
  width: number;
  height: number;
  data: Uint8Array;
}

function spans(src: number, dst: number) {
  const out: { from: number; weights: number[] }[] = [];
  const step = src / dst;
  for (let i = 0; i < dst; i++) {
    const a = i * step, b = (i + 1) * step;
    const from = Math.floor(a), to = Math.min(src, Math.ceil(b));
    const weights: number[] = [];
    for (let j = from; j < to; j++) weights.push((Math.min(b, j + 1) - Math.max(a, j)) / step);
    out.push({ from, weights });
  }
  return out;
}

export function flatten(r: Raster): Rgb {
  const n = r.width * r.height, data = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = r.data[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) data[i * 3 + c] = Math.round(r.data[i * 4 + c] * a + 255 * (1 - a));
  }
  return { width: r.width, height: r.height, data };
}

export function resample(src: Rgb, width: number, height: number): Rgb {
  if (src.width === width && src.height === height) return { width, height, data: src.data.slice() };
  const xs = spans(src.width, width), ys = spans(src.height, height);
  // across first, then down
  const mid = new Float64Array(width * src.height * 3);
  for (let y = 0; y < src.height; y++)
    for (let x = 0; x < width; x++) {
      const { from, weights } = xs[x];
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < weights.length; k++) {
        const s = (y * src.width + from + k) * 3, w = weights[k];
        r += src.data[s] * w; g += src.data[s + 1] * w; b += src.data[s + 2] * w;
      }
      const o = (y * width + x) * 3;
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b;
    }
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const { from, weights } = ys[y];
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < weights.length; k++) {
        const s = ((from + k) * width + x) * 3, w = weights[k];
        r += mid[s] * w; g += mid[s + 1] * w; b += mid[s + 2] * w;
      }
      const o = (y * width + x) * 3;
      data[o] = Math.min(255, Math.max(0, Math.round(r)));
      data[o + 1] = Math.min(255, Math.max(0, Math.round(g)));
      data[o + 2] = Math.min(255, Math.max(0, Math.round(b)));
    }
  }
  return { width, height, data };
}
