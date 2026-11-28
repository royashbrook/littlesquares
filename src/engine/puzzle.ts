// a picture in, a numbered puzzle out. the same raster and options always give the same puzzle.
import { hex, lightness } from "./color.ts";
import { quantize } from "./quantize.ts";
import { buildRegions, mergeSmall, smooth } from "./regions.ts";
import { flatten, resample, type Rgb } from "./resample.ts";
import type { Grid, MakeOptions, Puzzle, Raster, RGB, Style } from "./types.ts";

export const MIN_COLORS = 2;
export const MAX_COLORS = 16;
export const MAX_SIDE = 512;

const lerp = (a: number, b: number, t: number) => a * (b / a) ** t;
const clamp01 = (t: number) => (Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0);

/** the detail slider, 0 to 1, in pixels. squares run from 16 cells across to 200; shapes from a
 * 90 pixel working picture with big spots to 320 with spots a few pixels big */
export function gridFor(style: Style, detail: number): Grid {
  const t = clamp01(detail);
  if (style === "squares") return { across: Math.round(lerp(16, 200, t)), minArea: 1, minDepth: 0, smooth: 0 };
  return {
    across: Math.round(lerp(90, 320, t)),
    minArea: Math.max(4, Math.round(lerp(48, 4, t))),
    // every spot holds a 3x3 block at the low end, a plus shape in the middle, and at the very top a
    // spot may be one pixel wide. max zoom follows the thinnest spot, so each stays tappable
    minDepth: t < 0.4 ? 6 : t < 0.8 ? 4 : 3,
    smooth: t < 0.35 ? 2 : t < 0.75 ? 1 : 0,
  };
}

/** palette sorted light to dark, unused colors dropped, labels renumbered to match */
export function tidyPalette(palette: RGB[], labels: Uint8Array): { palette: RGB[]; labels: Uint8Array } {
  const used = new Uint8Array(palette.length);
  for (const l of labels) used[l] = 1;
  const order = palette.map((_, i) => i).filter((i) => used[i])
    .sort((a, b) => lightness(palette[b]) - lightness(palette[a]) || hex(palette[a]).localeCompare(hex(palette[b])) || a - b);
  const remap = new Uint8Array(palette.length);
  order.forEach((old, i) => (remap[old] = i));
  return { palette: order.map((i) => palette[i]), labels: labels.map((l) => remap[l]) };
}

export function makeFromGrid(raster: Raster, style: Style, colors: number, grid: Grid): Puzzle {
  const k = Math.max(MIN_COLORS, Math.min(MAX_COLORS, Math.round(colors)));
  const src = flatten(raster);
  const across = Math.max(1, Math.min(MAX_SIDE, grid.across));
  const w = across, h = Math.max(1, Math.min(MAX_SIDE, Math.round((across * raster.height) / raster.width)));
  const small: Rgb = resample(src, w, h);
  const q = quantize(small, k);
  let labels = q.labels;
  if (style === "shapes") {
    for (let i = 0; i < grid.smooth; i++) labels = smooth(w, h, labels, q.palette.length);
    labels = mergeSmall(w, h, labels, q.palette, grid.minArea, grid.minDepth);
  }
  const tidy = tidyPalette(q.palette, labels);
  const { regionOf, regions } = buildRegions(style, w, h, tidy.labels);
  return { style, w, h, palette: tidy.palette, labels: tidy.labels, regionOf, regions };
}

export function makePuzzle(raster: Raster, opts: MakeOptions): Puzzle {
  return makeFromGrid(raster, opts.style, opts.colors, gridFor(opts.style, opts.detail));
}

/** a saved puzzle comes back from its palette and labels alone */
export function fromLabels(style: Style, w: number, h: number, palette: RGB[], labels: Uint8Array): Puzzle {
  const { regionOf, regions } = buildRegions(style, w, h, labels);
  return { style, w, h, palette, labels, regionOf, regions };
}
