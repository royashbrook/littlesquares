import test from "node:test";
import assert from "node:assert/strict";
import { makeBuiltin } from "../src/content/builtin.ts";
import { ARTS, SIDE, artColors, artGrid } from "../src/content/pictures.ts";
import { dist2, toLab } from "../src/engine/color.ts";
import { findOne, isDone, maxScaleFor, nextColor, paintedArea, percentOf, regionAt, remaining, smallestWidth, startColor, TARGET, tryFill } from "../src/engine/paint.ts";
import { paleOf } from "../src/engine/thumb.ts";
import { narrowest } from "./narrow.js";
import { fromLabels, gridFor, makePuzzle, MAX_COLORS } from "../src/engine/puzzle.ts";
import { quantize } from "../src/engine/quantize.ts";
import { buildRegions, depth } from "../src/engine/regions.ts";
import { flatten, resample } from "../src/engine/resample.ts";
import { photo } from "./raster.js";

const pic = photo();
const same = (a, b) => {
  assert.deepEqual(a.palette, b.palette);
  assert.deepEqual([...a.labels], [...b.labels]);
  assert.deepEqual(a.regions, b.regions);
};

/** every spot's number sits on a pixel of that spot */
function labelsInside(p) {
  for (const r of p.regions) {
    const [x, y] = r.labelPoint;
    assert.ok(x >= 0 && y >= 0 && x < p.w && y < p.h, `spot ${r.id} label off the picture`);
    assert.equal(p.regionOf[y * p.w + x], r.id, `spot ${r.id} label outside its spot`);
    assert.equal(p.labels[y * p.w + x], r.color);
  }
}

test("quantizing is the same every time", () => {
  const img = resample(flatten(pic), 120, 120);
  const a = quantize(img, 9), b = quantize(img, 9);
  assert.deepEqual(a.palette, b.palette);
  assert.deepEqual([...a.labels], [...b.labels]);
  for (const style of ["squares", "shapes"]) same(makePuzzle(pic, { style, colors: 8, detail: 0.4 }), makePuzzle(pic, { style, colors: 8, detail: 0.4 }));
});

test("the color count is honored", () => {
  for (const style of ["squares", "shapes"])
    for (let k = 6; k <= 16; k += 2) {
      const p = makePuzzle(pic, { style, colors: k, detail: 0.5 });
      assert.ok(p.palette.length <= k, `${style} ${k}: ${p.palette.length}`);
      assert.ok(p.palette.length >= Math.min(k, 6) - 1, `${style} ${k}: only ${p.palette.length}`);
      assert.ok(p.labels.every((l) => l < p.palette.length));
    }
  assert.ok(makePuzzle(pic, { style: "squares", colors: 99, detail: 0 }).palette.length <= MAX_COLORS);
});

test("squares make the grid the detail asks for, one spot per cell", () => {
  for (const detail of [0, 0.25, 0.5, 0.75, 1]) {
    const p = makePuzzle(pic, { style: "squares", colors: 8, detail });
    assert.equal(p.w, gridFor("squares", detail).across);
    assert.equal(p.h, p.w);
    assert.equal(p.regions.length, p.w * p.h);
    labelsInside(p);
  }
  assert.equal(gridFor("squares", 0).across, 16);
  assert.equal(gridFor("squares", 1).across, 200);
});

test("shapes leave no spot under the minimum size, and every number is inside its spot", () => {
  for (const detail of [0, 0.3, 0.6, 1]) {
    const g = gridFor("shapes", detail);
    const p = makePuzzle(pic, { style: "shapes", colors: 10, detail });
    const d = depth(p.w, p.h, p.regionOf);
    const deepest = new Map();
    for (let i = 0; i < d.length; i++) deepest.set(p.regionOf[i], Math.max(deepest.get(p.regionOf[i]) ?? 0, d[i]));
    for (const r of p.regions) {
      assert.ok(r.area >= g.minArea, `detail ${detail}: spot ${r.id} is ${r.area} pixels`);
      assert.ok(deepest.get(r.id) >= g.minDepth, `detail ${detail}: spot ${r.id} is too thin`);
    }
    labelsInside(p);
    // more detail is more spots
    if (detail > 0) assert.ok(p.regions.length > makePuzzle(pic, { style: "shapes", colors: 10, detail: detail - 0.3 }).regions.length);
  }
});

test("full zoom makes the narrowest spot a comfortable finger target, at every detail", () => {
  for (const style of ["squares", "shapes"])
    for (const detail of [0, 0.25, 0.5, 0.75, 0.9, 1]) {
      const p = makePuzzle(pic, { style, colors: 16, detail });
      // the zoom the board allows when the picture fits the screen at a tiny scale, so only the
      // spot-size term can carry it
      const full = maxScaleFor(p, 0.01);
      assert.equal(full, TARGET / smallestWidth(p));
      const css = full * narrowest(p);
      assert.ok(css >= 44, `${style} detail ${detail}: the narrowest spot is ${css.toFixed(1)} css px at full zoom`);
    }
});

test("the top of the detail range is quick enough for a tablet", () => {
  for (const style of ["squares", "shapes"]) {
    const t = performance.now();
    const p = makePuzzle(pic, { style, colors: 16, detail: 1 });
    const ms = performance.now() - t;
    // about 150ms here on a laptop; an ipad is a few times slower and the preview still has to keep up
    assert.ok(ms < 1000, `${style} took ${Math.round(ms)}ms`);
    const low = makePuzzle(pic, { style, colors: 16, detail: 0 }).regions.length;
    if (style === "squares") assert.equal(p.regions.length, 200 * 200);
    // the same picture at the top of the range has many times the spots it has at the bottom
    else assert.ok(p.regions.length > 8 * low, `${style}: ${p.regions.length} spots at the top, ${low} at the bottom`);
    labelsInside(p);
  }
});

test("regions rebuilt from labels alone give the same spots", () => {
  for (const style of ["squares", "shapes"]) {
    const p = makePuzzle(pic, { style, colors: 9, detail: 0.5 });
    const back = buildRegions(style, p.w, p.h, p.labels);
    assert.deepEqual(back.regions, p.regions);
    assert.deepEqual([...back.regionOf], [...p.regionOf]);
  }
});

test("every built-in picture is our own 24 by 24 art and works in both styles", () => {
  assert.ok(ARTS.length >= 12);
  assert.equal(new Set(ARTS.map((a) => a.id)).size, ARTS.length);
  for (const art of ARTS) {
    assert.equal(art.rows.length, SIDE, art.id);
    const used = new Set();
    art.rows.forEach((row, y) => {
      assert.equal(row.length, SIDE, `${art.id} row ${y}`);
      for (const ch of row) {
        assert.ok(art.colors[ch], `${art.id} row ${y} has ${ch}`);
        used.add(ch);
      }
    });
    assert.deepEqual([...used].sort(), Object.keys(art.colors).sort(), `${art.id} colors used`);
    assert.ok(artColors(art) <= MAX_COLORS);
    for (const style of ["squares", "shapes"]) {
      const p = makeBuiltin(art, style);
      assert.equal(p.palette.length, artColors(art), `${art.id} ${style} kept its colors`);
      labelsInside(p);
      const g = artGrid(style);
      if (style === "shapes") for (const r of p.regions) assert.ok(r.area >= g.minArea, `${art.id} spot ${r.id}`);
      else assert.equal(p.regions.length, SIDE * SIDE);
      same(p, makeBuiltin(art, style));
    }
  }
});

test("only the right number fills, a wrong one changes nothing", () => {
  const p = makeBuiltin(ARTS[0], "shapes");
  const filled = new Uint8Array(p.regions.length);
  const r = p.regions[3];
  const wrong = (r.color + 1) % p.palette.length;
  assert.equal(tryFill(p, filled, r.id, wrong), "wrong");
  assert.equal(filled[r.id], 0);
  assert.equal(tryFill(p, filled, r.id, r.color), "filled");
  assert.equal(tryFill(p, filled, r.id, r.color), "already");
  assert.equal(tryFill(p, filled, -1, 0), "outside");
  assert.equal(regionAt(p, ...r.labelPoint), r.id);
  assert.equal(regionAt(p, -1, 0), -1);
});

test("find one visits every spot still to paint, smallest first, then round again", () => {
  const p = makePuzzle(pic, { style: "shapes", colors: 8, detail: 0.6 });
  const filled = new Uint8Array(p.regions.length);
  const color = p.regions[0].color;
  const all = p.regions.filter((r) => r.color === color).sort((a, b) => a.area - b.area || a.id - b.id).map((r) => r.id);
  assert.ok(all.length >= 4, "enough spots of one color to see it go round");
  const seen = [];
  let at = -1;
  for (let i = 0; i < all.length; i++) seen.push((at = findOne(p, filled, color, at)));
  assert.deepEqual(seen, all);
  assert.equal(findOne(p, filled, color, at), all[0], "and back to the start");
  // a spot painted in the meantime is skipped, and the order carries on from where it was
  filled[all[2]] = 1;
  assert.equal(findOne(p, filled, color, all[1]), all[3]);
});

test("painting every spot finishes the picture, color by color", () => {
  const p = makeBuiltin(ARTS[1], "shapes");
  const filled = new Uint8Array(p.regions.length);
  let color = 0;
  for (let guard = 0; guard < 10_000 && !isDone(p, filled); guard++) {
    const left = remaining(p, filled);
    if (!left[color]) { color = nextColor(p, filled, color); continue; }
    const id = findOne(p, filled, color);
    assert.ok(id >= 0);
    assert.equal(tryFill(p, filled, id, color), "filled");
  }
  assert.ok(isDone(p, filled));
  assert.ok(remaining(p, filled).every((n) => n === 0));
});

test("progress counts painted area, so a picture is as far along as it looks", () => {
  for (const art of ARTS)
    for (const style of ["squares", "shapes"]) {
      const p = makeBuiltin(art, style), size = p.w * p.h;
      assert.equal(p.regions.reduce((n, r) => n + r.area, 0), size, `${art.id} ${style}: the spots cover the picture`);
      const filled = new Uint8Array(p.regions.length);
      assert.equal(percentOf(paintedArea(p, filled), size), 0);
      filled.fill(1);
      assert.equal(percentOf(paintedArea(p, filled), size), 100);
      // one spot short is never 100
      filled[p.regions.reduce((a, r) => (r.area < a.area ? r : a)).id] = 0;
      assert.ok(percentOf(paintedArea(p, filled), size) < 100, `${art.id} ${style}`);
      // and the first spot painted always moves it off 0, even a cell that is a sliver of the picture
      filled.fill(0);
      filled[p.regions.reduce((a, r) => (r.area < a.area ? r : a)).id] = 1;
      assert.ok(percentOf(paintedArea(p, filled), size) >= 1, `${art.id} ${style}`);
    }
  // a top-detail picture: one cell of 40,000 shows 1, one short of all shows 99
  assert.equal(percentOf(1, 40_000), 1);
  assert.equal(percentOf(39_999, 40_000), 99);
  // the cat in shapes with everything but its thin outline painted: most of the picture, not a third
  const cat = makeBuiltin(ARTS.find((a) => a.id === "cat"), "shapes");
  const outline = cat.palette.length - 1;
  const filled = new Uint8Array(cat.regions.length);
  for (const r of cat.regions) if (r.color !== outline) filled[r.id] = 1;
  const outlineArea = cat.regions.filter((r) => r.color === outline).reduce((n, r) => n + r.area, 0);
  assert.equal(paintedArea(cat, filled), cat.w * cat.h - outlineArea);
  assert.equal(percentOf(paintedArea(cat, filled), cat.w * cat.h), Math.floor(((cat.w * cat.h - outlineArea) / (cat.w * cat.h)) * 100));
  assert.ok(percentOf(paintedArea(cat, filled), cat.w * cat.h) > 80);
});

test("the color picked for you at the start is one a child can see change", () => {
  const plain = (c) => {
    const g = paleOf(c);
    return Math.sqrt(dist2(toLab(c), toLab([g, g, g])));
  };
  /** the area still to paint of each color */
  const areaLeft = (p, filled) => {
    const a = p.palette.map(() => 0);
    for (const r of p.regions) if (!filled[r.id]) a[r.color] += r.area;
    return a;
  };
  const puzzles = [
    ...ARTS.flatMap((art) => ["squares", "shapes"].map((style) => [`${art.id} ${style}`, makeBuiltin(art, style)])),
    ...[2, 5, 9].flatMap((s) => ["squares", "shapes"].map((style) => [`photo ${s} ${style}`, makePuzzle(photo(400, 400, s), { style, colors: 10, detail: 0.35 })])),
  ];
  for (const [name, p] of puzzles) {
    const filled = new Uint8Array(p.regions.length);
    const c = startColor(p, filled), left = areaLeft(p, filled);
    const clear = p.palette.map((_, i) => i).filter((i) => left[i] > 0 && plain(p.palette[i]) >= 30);
    assert.ok(clear.length, `${name}: a color that shows`);
    assert.ok(left[c] > 0, name);
    assert.ok(plain(p.palette[c]) >= 30, `${name}: color ${c + 1} is too close to a blank spot`);
    // of the colors that show, it is the one with the most of the picture to paint, the lower number on a tie
    for (const i of clear) assert.ok(left[i] < left[c] || (left[i] === left[c] && i >= c), `${name}: color ${i + 1} has more to paint than color ${c + 1}`);
  }
  // it goes by what is left: with all but one spot of it painted, another color is picked
  const big = makeBuiltin(ARTS.find((a) => a.id === "cat"), "squares");
  const part = new Uint8Array(big.regions.length), was = startColor(big, part);
  big.regions.filter((r) => r.color === was).slice(1).forEach((r) => (part[r.id] = 1));
  assert.notEqual(startColor(big, part), was);
  // the cat's color 1 is a cream that looks like a blank spot
  const cat = makeBuiltin(ARTS.find((a) => a.id === "cat"), "squares");
  const filled = new Uint8Array(cat.regions.length);
  assert.notEqual(startColor(cat, filled), 0);
  // a finished color is skipped, and with only pale colors left one of them is still picked
  const first = startColor(cat, filled);
  for (const r of cat.regions) if (r.color === first) filled[r.id] = 1;
  assert.notEqual(startColor(cat, filled), first);
  for (const r of cat.regions) if (r.color !== 0) filled[r.id] = 1;
  assert.equal(startColor(cat, filled), 0);
  // two clear colors with the same area left: the lower number, wherever their spots sit
  const red = [220, 40, 40], navy = [30, 40, 110], cream = [255, 243, 224];
  for (const style of ["squares", "shapes"])
    for (const labels of [[0, 0, 1, 1], [1, 1, 0, 0], [0, 1, 0, 1]]) {
      const tie = fromLabels(style, 4, 1, [red, navy], Uint8Array.from(labels));
      assert.equal(startColor(tie, new Uint8Array(tie.regions.length)), 0, `${style} ${labels}`);
      // and with a pale color first, the lower of the two clear ones
      const pale = fromLabels(style, 6, 1, [cream, red, navy], Uint8Array.from([0, 0, ...labels.map((l) => l + 1)]));
      assert.equal(startColor(pale, new Uint8Array(pale.regions.length)), 1, `${style} pale first ${labels}`);
    }
  // the same tie among pale colors only
  const pales = fromLabels("squares", 2, 1, [cream, [250, 250, 245]], Uint8Array.from([1, 0]));
  assert.equal(startColor(pales, new Uint8Array(pales.regions.length)), 0);
});
