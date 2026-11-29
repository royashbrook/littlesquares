// a small picture of a puzzle for a gallery tile. the gallery keeps only these and a few numbers per
// picture, never the puzzle itself, so many big pictures cost a few kilobytes each at launch.
import { lightness } from "./color.ts";
import type { RGB } from "./types.ts";

export interface Thumb {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export const THUMB = 96;

/** a pale grey per color, lighter for light colors, so a picture shows faintly before it is painted */
export const paleOf = (c: RGB) => Math.round(200 + (lightness(c) / 100) * 52);

/** painted pixels in color, the rest pale. "faded" shows the whole art softened instead */
export function thumbnail(w: number, h: number, palette: RGB[], labels: Uint8Array, painted: (i: number) => boolean, faded = false, size = THUMB): Thumb {
  const tw = Math.max(1, Math.min(w, size)), th = Math.max(1, Math.round((tw * h) / w));
  const pale = palette.map(paleOf);
  const data = new Uint8ClampedArray(tw * th * 4);
  for (let ty = 0; ty < th; ty++)
    for (let tx = 0; tx < tw; tx++) {
      const sx = Math.min(w - 1, Math.floor(((tx + 0.5) * w) / tw)), sy = Math.min(h - 1, Math.floor(((ty + 0.5) * h) / th));
      const i = sy * w + sx, l = labels[i], c = palette[l], o = (ty * tw + tx) * 4;
      if (faded) for (let k = 0; k < 3; k++) data[o + k] = Math.round(c[k] * 0.45 + 255 * 0.55);
      else if (painted(i)) { data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; }
      else data[o] = data[o + 1] = data[o + 2] = pale[l];
      data[o + 3] = 255;
    }
  return { w: tw, h: th, data };
}
