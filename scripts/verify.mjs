// walks the whole content space the game can deal and proves every puzzle in it is paintable: every
// built-in picture in both styles, and made-up photos across the detail slider and the color count.
// a puzzle is paintable when every spot has its number inside it, no shapes spot is under the size
// that stays tappable, full zoom makes even the narrowest spot at least a 44px finger target, every
// color has a spot, and it saves and loads back the same, labels and painted spots included.
import { makeBuiltin } from "../src/content/builtin.ts";
import { ARTS, ART_IDS, artGrid } from "../src/content/pictures.ts";
import { TARGET, smallestWidth } from "../src/engine/paint.ts";
import { gridFor, makePuzzle } from "../src/engine/puzzle.ts";
import { depth } from "../src/engine/regions.ts";
import { fromSave, toSave } from "../src/engine/save.ts";
import { narrowest } from "../tests/narrow.js";
import { photo } from "../tests/raster.js";

const FINGER = 44;

const failed = [];
let puzzles = 0, slowest = 0, mostSpots = 0, worstFinger = Infinity;

function check(name, p, grid, colors) {
  puzzles++;
  const fail = (why) => failed.push(`${name}: ${why}`);
  if (p.palette.length > colors) fail(`${p.palette.length} colors, asked for ${colors}`);
  const used = new Uint8Array(p.palette.length);
  for (const r of p.regions) {
    used[r.color] = 1;
    const [x, y] = r.labelPoint;
    if (p.regionOf[y * p.w + x] !== r.id) fail(`spot ${r.id} has its number outside`);
  }
  if (used.some((u) => !u)) fail("a color with no spot");
  if (p.style === "shapes") {
    const d = depth(p.w, p.h, p.regionOf), deepest = new Uint16Array(p.regions.length);
    for (let i = 0; i < d.length; i++) deepest[p.regionOf[i]] = Math.max(deepest[p.regionOf[i]], d[i]);
    for (const r of p.regions) {
      if (r.area < grid.minArea) fail(`spot ${r.id} is ${r.area} pixels`);
      if (deepest[r.id] < grid.minDepth) fail(`spot ${r.id} is too thin`);
    }
  }
  // full zoom, measured against the narrowest spot as it really is, not as the game estimates it
  const css = (TARGET / smallestWidth(p)) * narrowest(p);
  if (css < FINGER) fail(`the narrowest spot is only ${css.toFixed(1)} css px at full zoom`);
  worstFinger = Math.min(worstFinger, css);
  // some spots painted, some not, in a pattern that is not the same for every puzzle
  const filled = Uint8Array.from({ length: p.regions.length }, (_, i) => ((i * 7 + puzzles) % 3 === 0 ? 1 : 0));
  const back = fromSave(toSave({ id: "p-verify", kind: "photo", art: null, puzzle: p, filled, created: 0, updated: 0 }), ART_IDS);
  if (!back) fail("does not load back");
  else {
    if (back.puzzle.w !== p.w || back.puzzle.h !== p.h || back.puzzle.style !== p.style) fail("comes back a different size or style");
    if (JSON.stringify(back.puzzle.palette) !== JSON.stringify(p.palette)) fail("comes back with other colors");
    if (back.puzzle.labels.length !== p.labels.length || back.puzzle.labels.some((l, i) => l !== p.labels[i])) fail("comes back with other numbers");
    if (back.filled.length !== filled.length || back.filled.some((f, i) => f !== filled[i])) fail("comes back with other spots painted");
    if (back.puzzle.regions.length !== p.regions.length) fail("comes back with another spot count");
  }
  mostSpots = Math.max(mostSpots, p.regions.length);
}

for (const art of ARTS)
  for (const style of ["squares", "shapes"]) {
    const p = makeBuiltin(art, style);
    check(`${art.id} ${style}`, p, artGrid(style), 16);
    if (JSON.stringify(p.regions) !== JSON.stringify(makeBuiltin(art, style).regions)) failed.push(`${art.id} ${style}: not the same twice`);
  }

const seeds = Number(process.argv[2] || 3);
for (let seed = 1; seed <= seeds; seed++) {
  const pic = photo(400, 400, seed);
  for (let step = 0; step <= 10; step++) {
    const detail = step / 10;
    for (const style of ["squares", "shapes"])
      for (const colors of [2, 6, 11, 16]) {
        const t = performance.now();
        const p = makePuzzle(pic, { style, colors, detail });
        slowest = Math.max(slowest, performance.now() - t);
        check(`photo ${seed} ${style} detail ${detail} colors ${colors}`, p, gridFor(style, detail), colors);
      }
  }
}

console.log(JSON.stringify({ puzzles, builtins: ARTS.length, mostSpots, slowestMs: Math.round(slowest), narrowestAtFullZoomCssPx: Math.round(worstFinger) }));
if (failed.length) {
  console.error(`FAIL: ${failed.length} problems\n${failed.slice(0, 20).join("\n")}`);
  process.exit(1);
}
console.log(`PASS: all ${puzzles} puzzles are paintable`);
