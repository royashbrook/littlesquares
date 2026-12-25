import { test, expect } from "./fixtures.js";
import { choose, fingers, makeWave, openArt, pinchOut, pointOf, savedArt, seed, SIZES, slide, state, tapSpot, todo, touchDrag } from "./helpers.js";

// a tap here is a real touch in both engines (page.touchscreen). playwright has no real drag or second
// finger in webkit, so chromium sends those through devtools as real touches, and webkit is sent the
// touch pointer events a finger makes. a stroke quicker than the board's hold is sent as those events in
// both, because devtools can take longer than the hold to send one. exact timing is in board.test.mjs

const PHONES = [[390, 844], [375, 667], [360, 640], [320, 568], [430, 932], [844, 390], [667, 375]];
const PICTURES = { "the cat": (page) => openArt(page, "cat", "squares"), "the big wave": (page) => makeWave(page, "squares") };

async function start(page, open, saves = []) {
  await seed(page, saves);
  await page.goto("/");
  await open(page);
  await still(page);
}
/** waits until the view has stopped moving, then says where it is */
async function still(page) {
  const view = () => page.evaluate(() => new Promise((done) => {
    const b = window.__littlesquaresBoard, at = () => `${b.scale} ${b.ox} ${b.oy}`, before = at();
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(at() === before))));
  }));
  await expect.poll(view).toBe(true);
  return page.evaluate(() => { const b = window.__littlesquaresBoard; return { square: b.scale, whole: b.fitScale, x: b.ox, y: b.oy }; });
}
const filled = async (page) => (await state(page)).picture.filled;
const fingerTap = async (page, id) => {
  const at = await pointOf(page, id);
  await page.touchscreen.tap(at.x, at.y);
};
const seeWhole = async (page) => {
  await page.locator("#fit").click();
  const v = await still(page);
  expect(v.square, "the whole picture").toBeCloseTo(v.whole, 2);
};
/** the squares nearest the middle of the picture: one of the picked color, and one of another */
async function middle(page) {
  const { selected, picture } = await state(page);
  const off = (s) => Math.hypot(s.x + 0.5 - picture.w / 2, s.y + 0.5 - picture.h / 2);
  const spots = (await todo(page)).sort((a, b) => off(a) - off(b));
  return { right: spots.find((s) => s.color === selected), other: spots.find((s) => s.color !== selected) };
}
/** the longest run of the picked color along one row */
async function longestRun(page) {
  const { selected } = await state(page);
  const mine = (await todo(page)).filter((s) => s.color === selected).sort((a, b) => a.y - b.y || a.x - b.x);
  let best = [], run = [];
  for (const s of mine) {
    const last = run.at(-1);
    run = last && last.y === s.y && last.x === s.x - 1 ? [...run, s] : [s];
    if (run.length > best.length) best = run;
  }
  return best;
}
/** one finger from a point to another over `ms`, lifted at the end. 0 is all at once */
async function drag(page, browserName, from, to, ms) {
  if (browserName !== "chromium" || !ms) return touchDrag(page, from, to, ms);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [from]);
  for (let k = 1; k <= 12; k++) {
    await page.waitForTimeout(ms / 12);
    await send("touchMove", [{ x: from.x + ((to.x - from.x) * k) / 12, y: from.y + ((to.y - from.y) * k) / 12 }]);
  }
  await send("touchEnd", []);
  await cdp.detach();
}
/** two fingers, the second landing after the first, moved together or apart */
async function twoFingers(page, browserName, a0, b0, a1, b1) {
  if (browserName !== "chromium") return fingers(page, a0, b0, a1, b1, { late: 60 });
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const at = (p, q, k, id) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, id });
  await send("touchStart", [at(a0, a0, 0, 1)]);
  await send("touchStart", [at(a0, a0, 0, 1), at(b0, b0, 0, 2)]);
  for (let k = 1; k <= 8; k++) await send("touchMove", [at(a0, a1, k / 8, 1), at(b0, b1, k / 8, 2)]);
  // lifted one at a time, as a hand does
  await send("touchEnd", [at(a1, a1, 0, 1)]);
  await send("touchEnd", []);
  await cdp.detach();
}

/** a finger's first tap brings the tapped square up close and paints nothing, the next one paints it */
async function tapZoomsThenPaints(page) {
  const { right, other } = await middle(page);
  const zoomsTo = async (spot, what) => {
    const before = await filled(page);
    await fingerTap(page, spot.id);
    const v = await still(page);
    expect(v.square, `${what}: css px across a square`).toBeCloseTo(48, 1);
    expect(await filled(page), `${what} paints nothing`).toBe(before);
    const stage = await page.locator(".stage").boundingBox(), at = await pointOf(page, spot.id);
    expect(Math.abs(at.x - (stage.x + stage.width / 2)), `${what}: centered across`).toBeLessThanOrEqual(1);
    expect(Math.abs(at.y - (stage.y + stage.height / 2)), `${what}: centered down`).toBeLessThanOrEqual(1);
  };
  await zoomsTo(right, "the picked color");
  await fingerTap(page, right.id);
  expect(await filled(page), "the next tap paints").toBe(1);
  expect((await todo(page)).some((s) => s.id === right.id), "and it is that square").toBe(false);
  // one tap back to the whole picture, and from there a tap zooms again, whatever it lands on
  await seeWhole(page);
  await zoomsTo(other, "another color");
  await expect(page.locator(".stage")).not.toHaveClass(/wiggle/);
  await seeWhole(page);
  await zoomsTo(right, "a painted square");
}

for (const [width, height] of PHONES)
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });
    for (const [what, open] of Object.entries(PICTURES)) {
      test(`${what}: a tap on squares too small to hit zooms in and paints nothing, the next tap paints`, async ({ page }) => {
        await start(page, open);
        await tapZoomsThenPaints(page);
      });

      test(`${what}: a finger dragged over the whole picture paints, from its first square to its last`, async ({ page, browserName }) => {
        await start(page, open);
        const whole = await still(page);
        const run = await longestRun(page), half = Math.floor(run.length / 2);
        expect(half).toBeGreaterThanOrEqual(4);
        const painted = async () => { const left = new Set((await todo(page)).map((s) => s.id)); return run.filter((s) => !left.has(s.id)).map((s) => s.x); };
        // slow, then a stroke lifted before the wait that tells a drag from a pinch is over
        await drag(page, browserName, await pointOf(page, run[0].id), await pointOf(page, run[half - 1].id), 400);
        expect(await painted(), "a slow drag").toEqual(run.slice(0, half).map((s) => s.x));
        await drag(page, browserName, await pointOf(page, run[half].id), await pointOf(page, run.at(-1).id), 0);
        expect(await painted(), "a quick stroke").toEqual(run.map((s) => s.x));
        expect(await filled(page)).toBe(run.length);
        expect(await still(page), "the view stays put").toEqual(whole);
      });

      test(`${what}: two fingers on the whole picture never paint, and never jump in`, async ({ page, browserName }) => {
        await start(page, open);
        const whole = await still(page), { right } = await middle(page);
        const a = await pointOf(page, right.id), b = { x: a.x + 60, y: a.y };
        // sliding together moves nothing on a picture that is all in view
        await twoFingers(page, browserName, a, b, { x: a.x, y: a.y + 20 }, { x: b.x, y: b.y + 20 });
        expect((await still(page)).square, "after a slide").toBeCloseTo(whole.square, 2);
        // spreading to half as wide again zooms by just that much
        await twoFingers(page, browserName, a, b, { x: a.x - 15, y: a.y }, { x: b.x + 15, y: b.y });
        expect((await still(page)).square / whole.square, "after a pinch").toBeCloseTo(1.5, 1);
        expect(await filled(page)).toBe(0);
      });

      test(`${what}: a mouse and a pencil can aim, so they paint at any size`, async ({ page }) => {
        await start(page, open);
        const whole = await still(page), run = await longestRun(page);
        await tapSpot(page, run[0].id);
        expect(await filled(page), "a mouse click").toBe(1);
        await page.evaluate((at) => {
          const c = document.querySelector(".stage canvas");
          for (const type of ["pointerdown", "pointerup"]) c.dispatchEvent(new PointerEvent(type, { pointerId: 71, pointerType: "pen", isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));
        }, await pointOf(page, run[1].id));
        expect(await filled(page), "a pencil tap").toBe(2);
        expect(await still(page), "the view stays put").toEqual(whole);
      });
    }
  });

test("a finger drag that starts on another number still moves the picture, and a tap off the picture does nothing", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await start(page, PICTURES["the cat"]);
  const stage = await page.locator(".stage").boundingBox();
  await page.touchscreen.tap(stage.x + 20, stage.y + stage.height / 2);
  expect((await state(page)).lastTap).toBe("outside");
  let v = await still(page);
  expect(v.square).toBeCloseTo(v.whole, 2);
  // big enough to move up and down, squares still too small to tap
  await pinchOut(page, { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }, 20, 40);
  v = await still(page);
  expect(v.square).toBeGreaterThan(v.whole * 1.5);
  expect(v.square).toBeLessThan(20);
  const { other } = await middle(page), at = await pointOf(page, other.id);
  await drag(page, browserName, at, { x: at.x, y: at.y - 40 }, 300);
  const after = await still(page);
  expect(after.y - v.y, "moved with the finger").toBeCloseTo(-40, 0);
  expect(after.square).toBe(v.square);
  expect(await filled(page)).toBe(0);
  // two fingers sliding move it back, and still neither paint nor jump in
  await slide(page, { x: at.x, y: at.y - 40 }, { x: 0, y: 30 });
  expect((await still(page)).square).toBeCloseTo(v.square, 2);
  expect(await filled(page)).toBe(0);
});

// the last one is an ipad mini on its side, or near enough a bigger one in a safari tab: the cat's
// squares are at their smallest on an ipad there, 23.8px
const IPADS = { "ipad portrait": SIZES["ipad portrait"], "ipad landscape": SIZES["ipad landscape"], "ipad mini landscape": { width: 1133, height: 744 } };
for (const [name, viewport] of Object.entries(IPADS))
  test.describe(name, () => {
    test.use({ viewport });
    test("the cat's squares are big enough, so a finger tap paints at once", async ({ page }) => {
      await start(page, PICTURES["the cat"]);
      const whole = await still(page);
      expect(whole.square).toBeGreaterThanOrEqual(20);
      if (name === "ipad mini landscape") expect(whole.square).toBeCloseTo(23.8, 1);
      await fingerTap(page, (await middle(page)).right.id);
      expect(await filled(page)).toBe(1);
      expect(await still(page)).toEqual(whole);
    });
    test("the big wave's are not, so a finger tap zooms in first", async ({ page }) => {
      await start(page, PICTURES["the big wave"]);
      await tapZoomsThenPaints(page);
    });
    test("a child who keeps tapping the big wave, three taps 300ms apart, has painted by the third", async ({ page }) => {
      await start(page, PICTURES["the big wave"]);
      const { right } = await middle(page), at = await pointOf(page, right.id);
      // the page's clock is stood in for and every frame drawn by hand, so the taps are 300ms apart
      // on any machine. the first is on the square, the rest where it went, the middle of the board
      const painted = await page.evaluate((first) => {
        const b = window.__littlesquaresBoard, c = document.querySelector(".stage canvas"), s = c.getBoundingClientRect();
        let t = performance.now() - 1000;
        Object.defineProperty(performance, "now", { value: () => t, configurable: true, writable: true });
        const send = (type, id, p) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
        const pass = (ms) => { for (let k = 0; k < ms; k += 20) { t += 20; b.draw(); } };
        try {
          return [0, 1, 2].map((i) => {
            const p = i ? { x: s.x + s.width / 2, y: s.y + s.height / 2 } : first;
            send("pointerdown", 91 + i, p);
            pass(80);
            send("pointerup", 91 + i, p);
            pass(220);
            return window.__littlesquares.state().picture.filled;
          });
        } finally {
          delete performance.now;
        }
      }, at);
      expect(painted).toEqual([0, 0, 1]);
      expect((await todo(page)).some((s) => s.id === right.id), "and it is the square first tapped").toBe(false);
    });
  });

test.describe("on a phone", () => {
  test.use({ viewport: SIZES["phone portrait"] });
  test("a quick double tap zooms in once and paints nothing: the second tap does not stop it halfway", async ({ page }) => {
    await start(page, PICTURES["the big wave"]);
    const { right } = await middle(page), at = await pointOf(page, right.id);
    // the page's clock is stood in for while the taps are sent, as in the pinch tests, so the second
    // lands exactly 150ms into the zoom on any machine
    const midway = await page.evaluate((p) => {
      const b = window.__littlesquaresBoard, c = document.querySelector(".stage canvas"), now = performance.now();
      let t = now - 150;
      Object.defineProperty(performance, "now", { value: () => t, configurable: true, writable: true });
      const tap = (id) => { for (const type of ["pointerdown", "pointerup"]) c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true })); };
      try {
        tap(81);
        t = now;
        b.draw();
        const scale = b.scale;
        tap(82);
        return scale;
      } finally {
        delete performance.now;
      }
    }, at);
    expect(midway, "the second tap landed during the zoom").toBeGreaterThan(20);
    expect(midway).toBeLessThan(47);
    const v = await still(page), stage = await page.locator(".stage").boundingBox(), now = await pointOf(page, right.id);
    expect(v.square).toBeCloseTo(48, 1);
    expect(Math.abs(now.x - (stage.x + stage.width / 2)), "on the square first tapped").toBeLessThanOrEqual(1);
    expect(Math.abs(now.y - (stage.y + stage.height / 2))).toBeLessThanOrEqual(1);
    expect((await state(page)).lastTap, "no wiggle, no paint").toBe("none");
    expect(await filled(page)).toBe(0);
    // once it has stopped, a tap paints as ever
    await fingerTap(page, right.id);
    expect(await filled(page)).toBe(1);
  });
  test("a finger tap on a shapes picture paints at once, as ever", async ({ page }) => {
    await start(page, (p) => openArt(p, "cat", "shapes"));
    const whole = await still(page);
    await fingerTap(page, (await middle(page)).right.id);
    expect(await filled(page)).toBe(1);
    expect(await still(page)).toEqual(whole);
  });
  test("a finished squares picture is shown whole, with nothing to zoom", async ({ page }) => {
    await seed(page, [savedArt("cat", "squares")]);
    await page.goto("/");
    await page.locator('[data-art="cat"] .open').click();
    await page.locator("#pick-squares").click();
    await expect(page.locator(".done h1")).toHaveText("All painted");
    const box = () => page.locator(".finished").boundingBox();
    const before = await box();
    await page.touchscreen.tap(before.x + before.width / 2, before.y + before.height / 2);
    expect(await box()).toEqual(before);
    await expect(page.locator(".painter")).toHaveCount(0);
  });
  test("a half-painted picture opens whole, and the last square still finishes it", async ({ page }) => {
    // every square but the last
    await start(page, PICTURES["the cat"], [savedArt("cat", "squares", 575)]);
    const [last] = await todo(page);
    await choose(page, last.color);
    const whole = await still(page);
    expect(whole.square).toBeCloseTo(whole.whole, 2);
    await fingerTap(page, last.id);
    await still(page);
    expect(await filled(page)).toBe(575);
    await fingerTap(page, last.id);
    await expect(page.locator(".done h1")).toHaveText("You did it!");
  });
});
