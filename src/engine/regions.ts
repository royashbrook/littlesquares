// spots: which pixels belong together, how deep each spot is, and the tidy-up that folds spots too
// small to tap into their neighbors. a spot is a 4-connected run of one color (shapes), or one
// cell (squares). ids follow the first pixel of each spot in reading order, so the same labels
// always give the same ids, which is what lets a save keep only the labels.
import { dist2, toLab } from "./color.ts";
import type { Region, RGB, Style } from "./types.ts";

export interface Components {
  regionOf: Uint32Array;
  count: number;
  color: number[];
  area: number[];
}

export function components(w: number, h: number, labels: Uint8Array): Components {
  const n = w * h, regionOf = new Uint32Array(n).fill(0xffffffff);
  const stack = new Int32Array(n);
  const color: number[] = [], area: number[] = [];
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (regionOf[start] !== 0xffffffff) continue;
    const c = labels[start], id = count++;
    let top = 0, size = 0;
    stack[top++] = start;
    regionOf[start] = id;
    while (top) {
      const p = stack[--top];
      size++;
      const x = p % w;
      if (x > 0 && regionOf[p - 1] === 0xffffffff && labels[p - 1] === c) { regionOf[p - 1] = id; stack[top++] = p - 1; }
      if (x < w - 1 && regionOf[p + 1] === 0xffffffff && labels[p + 1] === c) { regionOf[p + 1] = id; stack[top++] = p + 1; }
      if (p >= w && regionOf[p - w] === 0xffffffff && labels[p - w] === c) { regionOf[p - w] = id; stack[top++] = p - w; }
      if (p < n - w && regionOf[p + w] === 0xffffffff && labels[p + w] === c) { regionOf[p + w] = id; stack[top++] = p + w; }
    }
    color.push(c);
    area.push(size);
  }
  return { regionOf, count, color, area };
}

/** chamfer 3-4 distance from each pixel to the nearest pixel outside its spot (or off the picture) */
export function depth(w: number, h: number, regionOf: Uint32Array): Uint16Array {
  const n = w * h, d = new Uint16Array(n).fill(65535);
  const at = (p: number, x: number, y: number, dx: number, dy: number, step: number) => {
    const qx = x + dx, qy = y + dy;
    if (qx < 0 || qy < 0 || qx >= w || qy >= h) return step;
    const q = qy * w + qx;
    return regionOf[q] === regionOf[p] ? d[q] + step : step;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      d[p] = Math.min(d[p], at(p, x, y, -1, 0, 3), at(p, x, y, 0, -1, 3), at(p, x, y, -1, -1, 4), at(p, x, y, 1, -1, 4));
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      d[p] = Math.min(d[p], at(p, x, y, 1, 0, 3), at(p, x, y, 0, 1, 3), at(p, x, y, 1, 1, 4), at(p, x, y, -1, 1, 4));
    }
  return d;
}

/** the spot list for a label picture. squares: every cell is a spot. shapes: every connected run */
export function buildRegions(style: Style, w: number, h: number, labels: Uint8Array): { regionOf: Uint32Array; regions: Region[] } {
  const n = w * h;
  if (style === "squares") {
    const regionOf = new Uint32Array(n);
    const regions: Region[] = new Array(n);
    for (let p = 0; p < n; p++) {
      regionOf[p] = p;
      const x = p % w, y = (p - x) / w;
      regions[p] = { id: p, color: labels[p], area: 1, labelPoint: [x, y], radius: 0.5, inner: 1, box: [x, y, x + 1, y + 1] };
    }
    return { regionOf, regions };
  }
  const comp = components(w, h, labels);
  const d = depth(w, h, comp.regionOf);
  const m = comp.count;
  const best = new Uint16Array(m), sx = new Float64Array(m), sy = new Float64Array(m), cnt = new Uint32Array(m);
  const box = Array.from({ length: m }, () => [Infinity, Infinity, -Infinity, -Infinity]);
  for (let p = 0; p < n; p++) {
    const r = comp.regionOf[p], x = p % w, y = (p - x) / w;
    if (d[p] > best[r]) best[r] = d[p];
    const b = box[r];
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x + 1 > b[2]) b[2] = x + 1;
    if (y + 1 > b[3]) b[3] = y + 1;
  }
  // the deepest pixels can be a whole ridge: the number goes on the one nearest the ridge's middle
  for (let p = 0; p < n; p++) {
    const r = comp.regionOf[p];
    if (d[p] !== best[r]) continue;
    const x = p % w;
    sx[r] += x; sy[r] += (p - x) / w; cnt[r]++;
  }
  // the biggest square inside each spot: each pixel is the corner of a square one bigger than the
  // smallest of the three squares above and to its left, when all of them are the same spot
  const sq = new Uint16Array(n), inner = new Uint16Array(m);
  for (let p = 0; p < n; p++) {
    const r = comp.regionOf[p], x = p % w;
    sq[p] = x > 0 && p >= w && comp.regionOf[p - 1] === r && comp.regionOf[p - w] === r && comp.regionOf[p - w - 1] === r
      ? 1 + Math.min(sq[p - 1], sq[p - w], sq[p - w - 1])
      : 1;
    if (sq[p] > inner[r]) inner[r] = sq[p];
  }
  const point = new Int32Array(m).fill(-1), pd = new Float64Array(m).fill(Infinity);
  for (let p = 0; p < n; p++) {
    const r = comp.regionOf[p];
    if (d[p] !== best[r]) continue;
    const x = p % w, y = (p - x) / w;
    const e = (x - sx[r] / cnt[r]) ** 2 + (y - sy[r] / cnt[r]) ** 2;
    if (e < pd[r]) { pd[r] = e; point[r] = p; }
  }
  const regions: Region[] = new Array(m);
  for (let r = 0; r < m; r++) {
    const p = point[r], x = p % w;
    const b = box[r];
    regions[r] = { id: r, color: comp.color[r], area: comp.area[r], labelPoint: [x, (p - x) / w], radius: best[r] / 3, inner: inner[r], box: [b[0], b[1], b[2], b[3]] };
  }
  return { regionOf: comp.regionOf, regions };
}

/** 3x3 majority vote, which rounds off speckle and stair steps. a tie keeps the pixel as it was */
export function smooth(w: number, h: number, labels: Uint8Array, k: number): Uint8Array {
  const out = new Uint8Array(labels.length), votes = new Uint16Array(k);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      votes.fill(0);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const qx = x + dx, qy = y + dy;
          if (qx >= 0 && qy >= 0 && qx < w && qy < h) votes[labels[qy * w + qx]]++;
        }
      const own = labels[y * w + x];
      let pick = own;
      for (let c = 0; c < k; c++) if (votes[c] > votes[pick]) pick = c;
      out[y * w + x] = pick;
    }
  return out;
}

/** folds every spot under the minimum area or depth into the neighbor it shares the most edge with,
 * until none is left. every pass removes at least one spot, so it always ends */
export function mergeSmall(w: number, h: number, labels: Uint8Array, palette: RGB[], minArea: number, minDepth: number): Uint8Array {
  const lab = palette.map(toLab);
  let out = labels.slice();
  for (let pass = 0; pass < 10000; pass++) {
    const comp = components(w, h, out);
    if (comp.count < 2) break;
    const d = depth(w, h, comp.regionOf);
    const deepest = new Uint16Array(comp.count);
    for (let p = 0; p < out.length; p++) if (d[p] > deepest[comp.regionOf[p]]) deepest[comp.regionOf[p]] = d[p];
    const small = new Uint8Array(comp.count);
    let any = false;
    for (let r = 0; r < comp.count; r++)
      if (comp.area[r] < minArea || deepest[r] < minDepth) { small[r] = 1; any = true; }
    if (!any) break;
    // shared edge lengths, only for the spots that have to go
    const shared = new Map<number, number>();
    const add = (a: number, b: number) => {
      const key = a * comp.count + b;
      shared.set(key, (shared.get(key) ?? 0) + 1);
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x, a = comp.regionOf[p];
        for (const q of [x + 1 < w ? p + 1 : -1, y + 1 < h ? p + w : -1]) {
          if (q < 0) continue;
          const b = comp.regionOf[q];
          if (a === b) continue;
          if (small[a]) add(a, b);
          if (small[b]) add(b, a);
        }
      }
    const target = new Int32Array(comp.count).fill(-1), most = new Int32Array(comp.count);
    for (const [key, len] of [...shared].sort((p, q) => p[0] - q[0])) {
      const a = Math.floor(key / comp.count), b = key % comp.count, t = target[a];
      const closer = t >= 0 && len === most[a] && dist2(lab[comp.color[b]], lab[comp.color[a]]) < dist2(lab[comp.color[t]], lab[comp.color[a]]);
      if (t < 0 || len > most[a] || closer) { target[a] = b; most[a] = len; }
    }
    const parent = Int32Array.from({ length: comp.count }, (_, i) => i);
    const find = (r: number) => {
      while (parent[r] !== r) r = parent[r] = parent[parent[r]];
      return r;
    };
    const order = [...Array(comp.count).keys()].filter((r) => small[r] && target[r] >= 0).sort((a, b) => comp.area[a] - comp.area[b] || a - b);
    let merged = 0;
    for (const r of order) {
      const into = find(target[r]), self = find(r);
      if (into === self) continue;
      parent[self] = into;
      merged++;
    }
    if (!merged) break;
    const next = new Uint8Array(out.length);
    for (let p = 0; p < out.length; p++) next[p] = comp.color[find(comp.regionOf[p])];
    out = next;
  }
  return out;
}
