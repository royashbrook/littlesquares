// one saved picture, small: the palette, the labels as runs, and one bit per spot that is painted.
// spots are worked out again on load. everything is checked, and anything wrong is refused whole.
import { decode, encode } from "./base64.ts";
import { fromHex, hex } from "./color.ts";
import { MAX_COLORS, MAX_SIDE, fromLabels } from "./puzzle.ts";
import { components } from "./regions.ts";
import type { Puzzle, RGB, Style } from "./types.ts";

export const SAVE_VERSION = 1;
export const MAX_SAVE_CHARS = 600_000;
const MAX_PIXELS = 320 * 320 + 1;

/** a photo of the player's own, one of our pictures, or a famous picture from the pack */
export type Kind = "photo" | "builtin" | "pack";

export interface Picture {
  id: string;
  kind: Kind;
  /** which built-in or pack picture; null for a photo */
  art: string | null;
  puzzle: Puzzle;
  /** one byte per spot, 1 once painted */
  filled: Uint8Array;
  created: number;
  updated: number;
}

export function packRuns(labels: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < labels.length; ) {
    const c = labels[i];
    let run = 1;
    while (i + run < labels.length && labels[i + run] === c) run++;
    out.push(c);
    // the run length as a little-endian base-128 number
    let n = run;
    while (n >= 128) { out.push((n & 127) | 128); n >>>= 7; }
    out.push(n);
    i += run;
  }
  return Uint8Array.from(out);
}

export function unpackRuns(bytes: Uint8Array, size: number, colors: number): Uint8Array | null {
  const labels = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < bytes.length; ) {
    const c = bytes[i++];
    if (c >= colors) return null;
    let n = 0, shift = 0, more = true;
    while (more) {
      if (i >= bytes.length || shift > 21) return null;
      const b = bytes[i++];
      n |= (b & 127) << shift;
      shift += 7;
      more = (b & 128) !== 0;
    }
    if (n < 1 || at + n > size) return null;
    labels.fill(c, at, at + n);
    at += n;
  }
  return at === size ? labels : null;
}

export function packBits(filled: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(filled.length / 8));
  for (let i = 0; i < filled.length; i++) if (filled[i]) out[i >> 3] |= 1 << (i & 7);
  return out;
}

function unpackBits(bytes: Uint8Array, n: number): Uint8Array | null {
  if (bytes.length !== Math.ceil(n / 8)) return null;
  const out = new Uint8Array(n);
  for (let i = 0; i < bytes.length * 8; i++) {
    const bit = (bytes[i >> 3] >> (i & 7)) & 1;
    if (i >= n) { if (bit) return null; continue; }
    out[i] = bit;
  }
  return out;
}

export const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function toSave(pic: Picture): string {
  const p = pic.puzzle;
  return JSON.stringify({
    v: SAVE_VERSION,
    id: pic.id,
    kind: pic.kind,
    art: pic.art,
    style: p.style,
    w: p.w,
    h: p.h,
    palette: p.palette.map(hex).join(""),
    labels: encode(packRuns(p.labels)),
    n: p.regions.length,
    filled: encode(packBits(pic.filled)),
    created: pic.created,
    updated: pic.updated,
  });
}

const isTime = (t: unknown): t is number => typeof t === "number" && Number.isInteger(t) && t >= 0 && t <= 8.64e15;
const isSide = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_SIDE;

/** a save checked all the way through, but with no spot list built: enough for a gallery tile */
export interface Checked {
  id: string;
  kind: Kind;
  art: string | null;
  style: Style;
  w: number;
  h: number;
  palette: RGB[];
  labels: Uint8Array;
  /** the spot of each pixel: null for squares, where a pixel is its own spot */
  regionOf: Uint32Array | null;
  filled: Uint8Array;
  created: number;
  updated: number;
}

/** a picture, or null for anything that is not one. never throws */
export function fromSave(raw: unknown, arts?: ReadonlySet<string>, pack?: ReadonlySet<string>): Picture | null {
  const c = checkSave(raw, arts, pack);
  if (!c) return null;
  const puzzle = fromLabels(c.style, c.w, c.h, c.palette, c.labels);
  if (puzzle.regions.length !== c.filled.length) return null;
  return { id: c.id, kind: c.kind, art: c.art, puzzle, filled: c.filled, created: c.created, updated: c.updated };
}

/** every check fromSave makes, without keeping more than the labels and one bit per spot. a built-in
 * must be one of `arts` and a pack picture one of `pack`, when those are given */
export function checkSave(raw: unknown, arts?: ReadonlySet<string>, pack?: ReadonlySet<string>): Checked | null {
  try {
    if (typeof raw !== "string" || raw.length > MAX_SAVE_CHARS) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    if (s.v !== SAVE_VERSION) return null;
    if (typeof s.id !== "string" || !ID.test(s.id)) return null;
    if (s.kind !== "photo" && s.kind !== "builtin" && s.kind !== "pack") return null;
    if (s.kind === "photo" && s.art !== null) return null;
    if (s.kind === "builtin" && (typeof s.art !== "string" || !ID.test(s.art) || (arts && !arts.has(s.art)))) return null;
    if (s.kind === "pack" && (typeof s.art !== "string" || !ID.test(s.art) || (pack && !pack.has(s.art)))) return null;
    if (s.style !== "squares" && s.style !== "shapes") return null;
    const style: Style = s.style;
    if (!isSide(s.w) || !isSide(s.h) || s.w * s.h > MAX_PIXELS) return null;
    if (typeof s.palette !== "string" || s.palette.length % 6 || s.palette.length < 6 || s.palette.length > MAX_COLORS * 6) return null;
    const palette: RGB[] = [];
    for (let i = 0; i < s.palette.length; i += 6) {
      const c = fromHex(s.palette.slice(i, i + 6));
      if (!c) return null;
      palette.push(c);
    }
    if (typeof s.labels !== "string" || typeof s.filled !== "string") return null;
    const runs = decode(s.labels);
    if (!runs) return null;
    const labels = unpackRuns(runs, s.w * s.h, palette.length);
    if (!labels) return null;
    // every color has at least one spot, or it would be a number nobody can ever finish
    const seen = new Uint8Array(palette.length);
    for (const l of labels) seen[l] = 1;
    if (seen.some((x) => !x)) return null;
    if (!isTime(s.created) || !isTime(s.updated)) return null;
    let count = s.w * s.h, regionOf: Uint32Array | null = null;
    if (style === "shapes") {
      const comp = components(s.w, s.h, labels);
      count = comp.count;
      regionOf = comp.regionOf;
    }
    if (s.n !== count) return null;
    const bits = decode(s.filled);
    if (!bits) return null;
    const filled = unpackBits(bits, count);
    if (!filled) return null;
    return { id: s.id, kind: s.kind, art: s.art, style, w: s.w, h: s.h, palette, labels, regionOf, filled, created: s.created, updated: s.updated };
  } catch {
    return null;
  }
}
