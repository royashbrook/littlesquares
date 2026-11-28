// painting rules. only the right number fills, a wrong tap changes nothing, and nothing ever counts
// a mistake.
import type { Puzzle } from "./types.ts";

export type FillResult = "filled" | "wrong" | "already" | "outside";

export const regionAt = (p: Puzzle, x: number, y: number) => {
  const px = Math.floor(x), py = Math.floor(y);
  if (px < 0 || py < 0 || px >= p.w || py >= p.h) return -1;
  return p.regionOf[py * p.w + px];
};

export function tryFill(p: Puzzle, filled: Uint8Array, region: number, color: number): FillResult {
  if (region < 0 || region >= p.regions.length) return "outside";
  if (filled[region]) return "already";
  if (p.regions[region].color !== color) return "wrong";
  filled[region] = 1;
  return "filled";
}

/** spots still to paint, per color */
export function remaining(p: Puzzle, filled: Uint8Array): number[] {
  const left = p.palette.map(() => 0);
  for (const r of p.regions) if (!filled[r.id]) left[r.color]++;
  return left;
}

export const filledCount = (filled: Uint8Array) => filled.reduce((n, f) => n + f, 0);
export const isDone = (p: Puzzle, filled: Uint8Array) => filledCount(filled) === p.regions.length;

/** a spot of this color still to paint, the smallest first because that is the one a child cannot find */
export function findOne(p: Puzzle, filled: Uint8Array, color: number, skip = -1): number {
  let best = -1;
  for (const r of p.regions) {
    if (filled[r.id] || r.color !== color || r.id === skip) continue;
    if (best < 0 || r.area < p.regions[best].area) best = r.id;
  }
  if (best < 0 && skip >= 0 && !filled[skip] && p.regions[skip]?.color === color) best = skip;
  return best;
}

/** the next color with spots left, after this one, wrapping round */
export function nextColor(p: Puzzle, filled: Uint8Array, from: number): number {
  const left = remaining(p, filled);
  for (let i = 1; i <= p.palette.length; i++) {
    const c = (from + i) % p.palette.length;
    if (left[c]) return c;
  }
  return from;
}

/** the narrowest spot's width in pixels: how far the view must zoom for every spot to be tappable */
export function smallestWidth(p: Puzzle): number {
  let r = Infinity;
  for (const g of p.regions) r = Math.min(r, g.radius);
  return Math.max(1, 2 * r);
}
