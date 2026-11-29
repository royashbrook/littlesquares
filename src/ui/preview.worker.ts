/// <reference lib="webworker" />
// makes the preview puzzle off the main thread, so moving a slider never freezes the screen. it
// gets a square of numbers (never the photo file), runs the same engine, and sends back only the
// palette, the labels and how many spots there are.
import { makePuzzle } from "../engine/puzzle.ts";
import type { Raster, RGB, Style } from "../engine/types.ts";

export interface PreviewJob {
  seq: number;
  raster: Raster;
  style: Style;
  colors: number;
  detail: number;
}
export interface PreviewResult {
  seq: number;
  style: Style;
  w: number;
  h: number;
  palette: RGB[];
  labels: Uint8Array;
  spots: number;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (e: MessageEvent<PreviewJob>) => {
  const { seq, raster, style, colors, detail } = e.data;
  const p = makePuzzle(raster, { style, colors, detail });
  const out: PreviewResult = { seq, style: p.style, w: p.w, h: p.h, palette: p.palette, labels: p.labels, spots: p.regions.length };
  scope.postMessage(out, [p.labels.buffer]);
};
