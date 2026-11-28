// pick at most k colors for a picture: median cut to start, then a few k-means passes, all in lab.
// nothing random anywhere, so one picture always gives one palette.
import { dist2, toLab, toRgb, type Lab } from "./color.ts";
import type { Rgb } from "./resample.ts";
import type { RGB } from "./types.ts";

export interface Quantized {
  palette: RGB[];
  /** palette index per pixel */
  labels: Uint8Array;
}

const PASSES = 6;
/** two palette colors closer than this (delta e) are one color to a child, so they become one */
const SAME = 5;

export function quantize(img: Rgb, k: number): Quantized {
  const n = img.width * img.height;
  // every distinct color once, with how often it shows up, in a fixed order
  const counts = new Map<number, number>();
  const key = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const c = (img.data[i * 3] << 16) | (img.data[i * 3 + 1] << 8) | img.data[i * 3 + 2];
    key[i] = c;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const colors = [...counts.keys()].sort((a, b) => a - b);
  const weight = colors.map((c) => counts.get(c)!);
  const lab: Lab[] = colors.map((c) => toLab([(c >> 16) & 255, (c >> 8) & 255, c & 255]));

  // median cut: split the box that holds the most error, along its longest side, at the weighted middle
  type Box = number[];
  const boxes: Box[] = [colors.map((_, i) => i)];
  const err = (box: Box) => {
    if (box.length < 2) return -1;
    const m = mean(box);
    let e = 0;
    for (const i of box) e += weight[i] * dist2(lab[i], m);
    return e;
  };
  const mean = (box: Box): Lab => {
    let w = 0, L = 0, A = 0, B = 0;
    for (const i of box) {
      w += weight[i];
      L += lab[i][0] * weight[i]; A += lab[i][1] * weight[i]; B += lab[i][2] * weight[i];
    }
    return [L / w, A / w, B / w];
  };
  const errs = [err(boxes[0])];
  while (boxes.length < k) {
    let pick = -1;
    for (let b = 0; b < boxes.length; b++) if (errs[b] > 0 && (pick < 0 || errs[b] > errs[pick])) pick = b;
    if (pick < 0) break;
    const box = boxes[pick];
    let axis = 0, span = -1;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity, hi = -Infinity;
      for (const i of box) { lo = Math.min(lo, lab[i][a]); hi = Math.max(hi, lab[i][a]); }
      if (hi - lo > span) { span = hi - lo; axis = a; }
    }
    const sorted = [...box].sort((p, q) => lab[p][axis] - lab[q][axis] || p - q);
    let total = 0;
    for (const i of sorted) total += weight[i];
    let acc = 0, cut = 1;
    for (let j = 0; j < sorted.length - 1; j++) {
      acc += weight[sorted[j]];
      cut = j + 1;
      if (acc * 2 >= total) break;
    }
    const left = sorted.slice(0, cut), right = sorted.slice(cut);
    boxes.splice(pick, 1, left, right);
    errs.splice(pick, 1, err(left), err(right));
  }
  let centers = boxes.map(mean);

  // k-means: each color to its nearest center, each center to the middle of its colors
  const nearest = (p: Lab, cs: Lab[]) => {
    let best = 0, bd = Infinity;
    for (let c = 0; c < cs.length; c++) {
      const d = dist2(p, cs[c]);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  for (let pass = 0; pass < PASSES; pass++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < colors.length; i++) {
      const s = sum[nearest(lab[i], centers)], w = weight[i];
      s[0] += w; s[1] += lab[i][0] * w; s[2] += lab[i][1] * w; s[3] += lab[i][2] * w;
    }
    // an empty center keeps its place rather than wandering off at random
    centers = centers.map((c, j) => (sum[j][0] ? [sum[j][1] / sum[j][0], sum[j][2] / sum[j][0], sum[j][3] / sum[j][0]] : c));
  }

  // colors a child could not tell apart become one, the more common one wins its place
  const use = centers.map(() => 0);
  for (let i = 0; i < colors.length; i++) use[nearest(lab[i], centers)] += weight[i];
  const order = centers.map((_, j) => j).sort((a, b) => use[b] - use[a] || a - b);
  const kept: Lab[] = [];
  for (const j of order) {
    if (!use[j]) continue;
    if (kept.some((c) => dist2(c, centers[j]) < SAME * SAME)) continue;
    kept.push(centers[j]);
  }
  centers = kept;

  const palette = centers.map(toRgb);
  const toIndex = new Map<number, number>();
  for (let i = 0; i < colors.length; i++) toIndex.set(colors[i], nearest(lab[i], centers));
  const labels = new Uint8Array(n);
  for (let i = 0; i < n; i++) labels[i] = toIndex.get(key[i])!;
  return { palette, labels };
}
