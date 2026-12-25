import { test, expect } from "./fixtures.js";
import { choose, fingerHeld, fingers, makeFromPhoto, openArt, paintSpots, PREFIX, pointOf, savedArt, seed, state, tapSpot, todo, touchDrag } from "./helpers.js";
import { makeBuiltin } from "../src/content/builtin.ts";
import { artById } from "../src/content/pictures.ts";
import { dist2, toLab } from "../src/engine/color.ts";
import { paleOf } from "../src/engine/thumb.ts";

/** of the colors that stand clearly apart from a blank spot once painted, the one that covers the
 * most of the picture, the lower number on a tie */
const biggestClear = (p) => {
  const area = p.palette.map(() => 0);
  for (const r of p.regions) area[r.color] += r.area;
  let best = -1;
  p.palette.forEach((c, i) => {
    const g = paleOf(c);
    if (Math.sqrt(dist2(toLab(c), toLab([g, g, g]))) >= 30 && (best < 0 || area[i] > area[best])) best = i;
  });
  return best;
};

/** the board waits this long (its HOLD) before a touch drag paints */
const HOLD = 150;

test("a pinch never paints, even when the second finger lands late on a drifting first", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const spots = await todo(page);
  // the first finger lands on a spot of the chosen color, in the middle of the grass
  const grass = spots.filter((s) => s.y === 22).sort((p, q) => p.x - q.x);
  const target = grass[Math.floor(grass.length / 2)];
  await choose(page, target.color);
  const spread = (p, q) => ({ x: p.x + (p.x - q.x) * 0.6, y: p.y + (p.y - q.y) * 0.6 });
  const pinch = async (opts) => {
    // from the whole picture each time, so the first finger is on the same spot every time
    await page.locator("#fit").click();
    await expect.poll(async () => { const s = await state(page); return s.view.scale - s.view.fitScale; }).toBeLessThan(0.01);
    const a = await pointOf(page, target.id), b = { x: a.x + 90, y: a.y - 60 };
    await fingers(page, a, b, spread(a, b), spread(b, a), opts);
    const s = await state(page);
    expect(s.view.scale, "it really was a pinch").toBeGreaterThan(s.view.fitScale);
    return s.picture.filled;
  };
  // as an ipad sends it: the first finger drifts 12px over 60ms before the second one arrives. the
  // helper sets the page's clock for each event, so this is exact on any machine
  expect(await pinch({ late: 60, drift: { x: 12, y: 0 } })).toBe(0);
  // right up to the edge of the wait
  expect(await pinch({ late: HOLD - 10, drift: { x: 12, y: 0 } })).toBe(0);
  // and the cases that were already right stay right: both together, or late with no drift
  expect(await pinch({})).toBe(0);
  expect(await pinch({ late: 60 })).toBe(0);
  // the clock the test stood in for is the page's real one again
  expect(await page.evaluate(() => Object.hasOwn(performance, "now"))).toBe(false);
});

test("the game ships no clock that a page script could swap", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const board = await page.evaluate(() => {
    const b = window.__littlesquaresBoard;
    const names = new Set();
    for (let o = b; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) names.add(k);
    return [...names];
  });
  // the board times touches with performance.now and nothing it carries can stand in for it
  expect(board.filter((k) => /^now$|clock/i.test(k))).toEqual([]);
  expect(board).toContain("drawn");
});

test("a touch drag paints once the wait is over, not before, and the wait is not endless", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const grass = (await todo(page)).filter((s) => s.y === 22).sort((p, q) => p.x - q.x);
  await choose(page, grass[0].color);
  // a finger that moves past the slop after the wait is a drag: it has painted before it lifts
  const after = await fingerHeld(page, await pointOf(page, grass[0].id), { x: 14, y: 0 }, HOLD + 10);
  expect(after).toBeGreaterThan(0);
  // the same move inside the wait has painted nothing until it lifts, then paints where it went
  const before = (await state(page)).picture.filled;
  const inside = await fingerHeld(page, await pointOf(page, grass[6].id), { x: 14, y: 0 }, HOLD - 10);
  expect(inside).toBe(before);
  expect((await state(page)).picture.filled).toBeGreaterThan(before);
});

test("a finger dragged along paints, whether slow or quick", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const spots = await todo(page);
  const grass = spots.filter((s) => s.y === 22).sort((p, q) => p.x - q.x);
  await choose(page, grass[0].color);
  // slow: well past the wait that tells a drag from the start of a pinch
  await touchDrag(page, await pointOf(page, grass[0].id), await pointOf(page, grass[9].id), 400);
  expect((await state(page)).picture.filled).toBe(10);
  // quick: lifted before that wait is over, so it paints where it went as it lifts
  await touchDrag(page, await pointOf(page, grass[10].id), await pointOf(page, grass.at(-1).id), 0);
  expect((await state(page)).picture.filled).toBe(grass.length);
});

test("find one on a color that is all done moves on to a color with spots left, and says so", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "strawberry", "squares");
  const spots = await todo(page);
  const counts = new Map();
  for (const s of spots) counts.set(s.color, (counts.get(s.color) ?? 0) + 1);
  const [color] = [...counts].sort((a, b) => a[1] - b[1])[0];
  await choose(page, color);
  for (const s of spots.filter((x) => x.color === color)) await tapSpot(page, s.id);
  // the player taps the finished color again, then find one
  await choose(page, color);
  expect((await state(page)).selected).toBe(color);
  const before = (await state(page)).view.scale;
  await page.locator("#find").click();
  await expect(page.locator("#hint")).toContainText(`All the ${color + 1}s are done`);
  const now = await state(page);
  expect(now.selected).not.toBe(color);
  await expect.poll(async () => (await state(page)).view.scale).toBeGreaterThan(before);
});

test("while a big picture is pinched, outlines wait, and come back when it stops", async ({ page }) => {
  await page.goto("/");
  await makeFromPhoto(page, { style: "shapes", detail: 100, more: 6 });
  await page.locator("#fit").click();
  await expect.poll(async () => (await state(page)).drawn.segments).toBeGreaterThan(5000);
  // two fingers down and moving, not lifted: a frame drawn now is mid-gesture
  const box = await page.locator(".stage").boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.evaluate(async (m) => {
    const c = document.querySelector(".stage canvas");
    const ev = (type, id, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: m.y, bubbles: true, cancelable: true, buttons: 1 }));
    ev("pointerdown", 51, m.x - 30);
    ev("pointerdown", 52, m.x + 30);
    for (let k = 1; k <= 4; k++) {
      ev("pointermove", 51, m.x - 30 - k);
      ev("pointermove", 52, m.x + 30 + k);
      await new Promise(requestAnimationFrame);
    }
    window.__during = window.__littlesquares.state().drawn;
    ev("pointerup", 51, m.x - 34);
    ev("pointerup", 52, m.x + 34);
  }, mid);
  const during = await page.evaluate(() => window.__during);
  expect(during.busy).toBe(true);
  expect(during.segments).toBe(0);
  await expect.poll(async () => (await state(page)).drawn.segments).toBeGreaterThan(5000);
});

test("the gallery shows our pictures and the photo tile", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#make")).toContainText("Make one from a photo");
  await expect(page.locator("#ours .tile")).toHaveCount(12);
  for (const name of ["Cat", "Puppy", "Fish", "Flower", "House", "Rocket", "Rainbow", "Strawberry", "Turtle", "Sun", "Butterfly", "Owl"])
    await expect(page.locator("#ours")).toContainText(name);
  await expect(page.locator("#mine")).toHaveCount(0);
  // a built-in asks which way to paint it
  await page.locator('[data-art="rocket"] .open').click();
  await expect(page.locator("#pick-squares")).toContainText("not started");
  await expect(page.locator("#pick-shapes")).toContainText("not started");
});

test("a built-in picture is painted to the end through the screen", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "cat", "shapes");
  const start = await state(page);
  expect(start.picture.style).toBe("shapes");
  expect(start.picture.filled).toBe(0);
  await paintSpots(page);
  await expect(page.locator(".done h1")).toHaveText("You did it!");
  expect((await state(page)).picture.done).toBe(true);
  await page.locator("#done-back").click();
  await expect(page.locator('[data-art="cat"] .badge.done')).toBeVisible();
  // opened again, it shows the finished picture
  await page.locator('[data-art="cat"] .open').click();
  await expect(page.locator("#pick-shapes")).toContainText("done");
  await page.locator("#pick-shapes").click();
  await expect(page.locator(".done h1")).toHaveText("All painted");
});

test("a finished color gets a check and the next color is picked for you", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "strawberry", "shapes");
  const spots = await todo(page);
  const counts = new Map();
  for (const s of spots) counts.set(s.color, (counts.get(s.color) ?? 0) + 1);
  const [color] = [...counts].sort((a, b) => a[1] - b[1])[0];
  await choose(page, color);
  for (const s of spots.filter((x) => x.color === color)) await tapSpot(page, s.id);
  await expect(page.locator(`.swatch[data-color="${color}"] .tick`)).toBeVisible();
  await expect(page.locator(`.swatch[data-color="${color}"]`)).toHaveAttribute("aria-label", `color ${color + 1}, all done`);
  expect((await state(page)).selected).not.toBe(color);
});

test("a wrong tap only wiggles: nothing is painted and nothing is counted", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const spots = await todo(page);
  const a = spots[0], b = spots.find((s) => s.color !== a.color);
  await choose(page, a.color);
  await tapSpot(page, b.id);
  const after = await state(page);
  expect(after.lastTap).toBe("wrong");
  expect(after.picture.filled).toBe(0);
  await expect(page.locator(".stage")).toHaveClass(/wiggle/);
  expect(await page.locator("body").textContent()).not.toMatch(/mistake|wrong|oops|try again/i);
  // the right one still paints
  await tapSpot(page, a.id);
  expect((await state(page)).picture.filled).toBe(1);
});

test("dragging a finger paints every spot of the chosen number it passes", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "house", "squares");
  const spots = await todo(page);
  // a run of the same color along one row: the grass along the bottom
  const row = spots.filter((s) => s.y === 22).sort((p, q) => p.x - q.x);
  expect(row.every((s) => s.color === row[0].color)).toBe(true);
  await choose(page, row[0].color);
  const from = await pointOf(page, row[0].id), to = await pointOf(page, row.at(-1).id);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  expect((await state(page)).picture.filled).toBe(row.length);
  // a drag that starts on another number moves the picture instead of painting
  const other = spots.find((s) => s.color !== row[0].color && s.y === 5);
  const at = await pointOf(page, other.id);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 120, at.y + 40, { steps: 6 });
  await page.mouse.up();
  expect((await state(page)).picture.filled).toBe(row.length);
});

test("find one zooms in to a spot still to paint", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "turtle", "squares");
  const before = await state(page);
  await page.locator("#find").click();
  await expect.poll(async () => (await state(page)).view.scale).toBeGreaterThan(before.view.scale);
  // the spot it found is on screen, and tapping it paints it
  const color = before.selected;
  const left = (await todo(page)).filter((s) => s.color === color);
  const box = await page.locator(".stage").boundingBox();
  const shown = [];
  for (const s of left) {
    const p = await pointOf(page, s.id);
    if (p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height) shown.push(s);
  }
  expect(shown.length).toBeGreaterThan(0);
  await tapSpot(page, shown[0].id);
  expect((await state(page)).picture.filled).toBe(1);
});

test("progress is still there after a reload", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "flower", "shapes");
  await paintSpots(page, 6);
  expect((await state(page)).picture.filled).toBe(6);
  await page.reload();
  await expect(page.locator('[data-art="flower"] .badge')).toBeVisible();
  await openArt(page, "flower", "shapes");
  expect((await state(page)).picture.filled).toBe(6);
  expect(await page.evaluate((k) => !!localStorage.getItem(k), `${PREFIX}b-flower-shapes`)).toBe(true);
});

test("an untouched built-in is not saved until something is painted", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "sun", "squares");
  await page.locator("#back").click();
  expect(await page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)), PREFIX)).toEqual([]);
});

test("progress is the share of the picture painted, the same on the bar, the card, the sheet and after a reload", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  await openArt(page, "cat", "shapes");
  // everything but the thin outline strips: most of the cat, though only a third of its spots
  const cat = makeBuiltin(artById("cat"), "shapes"), outline = cat.palette.length - 1;
  const left = cat.regions.filter((r) => r.color === outline).reduce((n, r) => n + r.area, 0);
  const want = `${Math.floor(((cat.w * cat.h - left) / (cat.w * cat.h)) * 100)}%`;
  const spots = (await todo(page)).filter((s) => s.color !== outline);
  for (const color of new Set(spots.map((s) => s.color))) {
    await choose(page, color);
    for (const s of spots.filter((x) => x.color === color)) await tapSpot(page, s.id);
  }
  expect((await state(page)).picture.filled).toBe(spots.length);
  await expect(page.locator("#progress")).toHaveText(`${want} painted`);
  await page.locator("#back").click();
  await expect(page.locator('[data-art="cat"] .badge')).toHaveText(want);
  await page.locator('[data-art="cat"] .open').click();
  await expect(page.locator("#pick-shapes")).toContainText(`${want} painted`);
  await page.reload();
  await expect(page.locator('[data-art="cat"] .badge')).toHaveText(want);
  await openArt(page, "cat", "shapes");
  await expect(page.locator("#progress")).toHaveText(`${want} painted`);
});

test("the color picked for you at the start shows when painted and has plenty to paint, and the first tap moves the counter", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  // the cat's color 1 is a cream like a blank spot; the puppy's first clear color is a single spot
  for (const art of ["cat", "puppy"])
    for (const style of ["squares", "shapes"]) {
      await openArt(page, art, style);
      const want = biggestClear(makeBuiltin(artById(art), style));
      expect(want).toBeGreaterThan(0);
      expect((await state(page)).selected, `${art} ${style}`).toBe(want);
      await expect(page.locator(`.swatch[data-color="${want}"]`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#progress")).toHaveText("0% painted");
      // a tap on one of its spots paints it, and the counter says so, however small the spot
      const spot = (await todo(page)).find((s) => s.color === want);
      await tapSpot(page, spot.id);
      expect((await state(page)).picture.filled).toBe(1);
      await expect(page.locator("#progress")).not.toHaveText("0% painted");
      await page.locator("#back").click();
    }
});

test("paint it again asks first, then starts fresh", async ({ page }) => {
  await seed(page, [savedArt("fish", "squares")]);
  await page.goto("/");
  await page.locator('[data-art="fish"] .open').click();
  await page.locator("#pick-squares").click();
  await expect(page.locator(".done")).toBeVisible();
  await page.locator("#again").click();
  await page.locator("#close").click();
  await expect(page.locator(".done")).toBeVisible();
  await page.locator("#again").click();
  await page.locator("#confirm-again").click();
  await expect(page.locator(".painter")).toBeVisible();
  expect((await state(page)).picture.filled).toBe(0);
});
