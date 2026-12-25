// painting rules. only the right number fills, a wrong tap changes nothing, and nothing ever counts
// a mistake. the board on screen paints through tryFill, so these are the rules the player meets.
import { dist2, toLab } from "./color.ts";
import { paleOf } from "./thumb.ts";
import type { Puzzle } from "./types.ts";

export type FillResult = "filled" | "wrong" | "already" | "outside";

/** css pixels across the narrowest spot at full zoom: comfortably more than a 44px finger target */
export const TARGET = 64;

export const regionAt = (p: Puzzle, x: number, y: number) => {
  const px = Math.floor(x), py = Math.floor(y);
  if (px < 0 || py < 0 || px >= p.w || py >= p.h) return -1;
  return p.regionOf[py * p.w + px];
};

/** what a tap on this spot with this color would do */
export function check(p: Puzzle, filled: Uint8Array, region: number, color: number): FillResult {
  if (region < 0 || region >= p.regions.length) return "outside";
  if (filled[region]) return "already";
  if (p.regions[region].color !== color) return "wrong";
  return "filled";
}

export const canPaint = (p: Puzzle, filled: Uint8Array, region: number, color: number) => check(p, filled, region, color) === "filled";

export function tryFill(p: Puzzle, filled: Uint8Array, region: number, color: number): FillResult {
  const result = check(p, filled, region, color);
  if (result === "filled") filled[region] = 1;
  return result;
}

/** spots still to paint, per color */
export function remaining(p: Puzzle, filled: Uint8Array): number[] {
  const left = p.palette.map(() => 0);
  for (const r of p.regions) if (!filled[r.id]) left[r.color]++;
  return left;
}

export const filledCount = (filled: Uint8Array) => filled.reduce((n, f) => n + f, 0);
export const isDone = (p: Puzzle, filled: Uint8Array) => filledCount(filled) === p.regions.length;

/** pixels painted. progress counts area, not spots, so a thin strip counts for as little as it looks */
export const paintedArea = (p: Puzzle, filled: Uint8Array) => p.regions.reduce((n, r) => n + (filled[r.id] ? r.area : 0), 0);
/** whole percent of the picture painted: 100 only once every pixel is, and at least 1 once anything
 * is, so the first tap on a big picture moves the counter */
export const percentOf = (painted: number, size: number) => (painted > 0 ? Math.max(1, Math.floor((painted / size) * 100)) : 0);

/** how far a color is from the pale grey of its blank spot: below this a painted spot looks blank */
const CLEAR = 30;
/** the color to start on: of the colors with spots left that clearly show once painted, the one with
 * the most of the picture left to paint, the lower number on a tie, so the first taps are easy to
 * find and easy to see. the numbers stay as they are; with only pale colors left, the same rule
 * picks among those */
export function startColor(p: Puzzle, filled: Uint8Array): number {
  const left = p.palette.map(() => 0);
  for (const r of p.regions) if (!filled[r.id]) left[r.color] += r.area;
  const clear = p.palette.map((c) => {
    const g = paleOf(c);
    return dist2(toLab(c), toLab([g, g, g])) >= CLEAR * CLEAR;
  });
  const pick = (only: boolean) => left.reduce((best, a, i) => (a > 0 && (!only || clear[i]) && (best < 0 || a > left[best]) ? i : best), -1);
  const best = pick(true);
  return Math.max(0, best >= 0 ? best : pick(false));
}

/** a spot of this color still to paint. the smallest comes first, because that is the one a child
 * cannot find; asked again with the last answer, it moves on to the next smallest, and round */
export function findOne(p: Puzzle, filled: Uint8Array, color: number, after = -1): number {
  const before = (a: number, b: number) => p.regions[a].area < p.regions[b].area || (p.regions[a].area === p.regions[b].area && a < b);
  let first = -1, next = -1;
  for (const r of p.regions) {
    if (filled[r.id] || r.color !== color) continue;
    if (first < 0 || before(r.id, first)) first = r.id;
    if (after >= 0 && after < p.regions.length && before(after, r.id) && (next < 0 || before(r.id, next))) next = r.id;
  }
  return next >= 0 ? next : first;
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

/** the narrowest spot, as the side of the biggest square that fits in it */
export function smallestWidth(p: Puzzle): number {
  let w = Infinity;
  for (const g of p.regions) w = Math.min(w, g.inner);
  return Number.isFinite(w) ? Math.max(1, w) : 1;
}

/** full zoom, in css pixels per puzzle pixel: the narrowest spot reaches TARGET across */
export const maxScaleFor = (p: Puzzle, fit: number) => Math.max(fit * 2, TARGET / smallestWidth(p));
