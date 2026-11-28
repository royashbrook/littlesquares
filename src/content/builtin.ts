// a built-in picture as a puzzle: the same engine a photo goes through, on our own pixel art
import { makeFromGrid } from "../engine/puzzle.ts";
import { thumbnail, type Thumb } from "../engine/thumb.ts";
import type { Puzzle, Style } from "../engine/types.ts";
import { artColors, artGrid, artRaster, type Art } from "./pictures.ts";

export const builtinId = (art: string, style: Style) => `b-${art}-${style}`;

export const makeBuiltin = (art: Art, style: Style): Puzzle => makeFromGrid(artRaster(art), style, artColors(art), artGrid(style));

const faded = new Map<string, Thumb>();
/** the art softened, for a picture nobody has started */
export function fadedThumb(art: Art, style: Style): Thumb {
  const key = builtinId(art.id, style);
  let t = faded.get(key);
  if (!t) {
    const p = makeBuiltin(art, style);
    t = thumbnail(p.w, p.h, p.palette, p.labels, () => true, true);
    faded.set(key, t);
  }
  return t;
}
