// a built-in picture as a puzzle: the same engine a photo goes through, on our own pixel art
import { makeFromGrid } from "../engine/puzzle.ts";
import type { Puzzle, Style } from "../engine/types.ts";
import { artColors, artGrid, artRaster, type Art } from "./pictures.ts";

export const builtinId = (art: string, style: Style) => `b-${art}-${style}`;

export const makeBuiltin = (art: Art, style: Style): Puzzle => makeFromGrid(artRaster(art), style, artColors(art), artGrid(style));
