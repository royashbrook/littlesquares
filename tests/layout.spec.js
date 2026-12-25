import { test, expect } from "./fixtures.js";
import { PACK } from "../src/content/pack.ts";
import { SIZES, choose, makeFromPhoto, offScreen, openArt, overflow, paintSpots, pinchOut, savedArt, seed, settled, slide, smallTargets, state, tapSpot, todo } from "./helpers.js";

for (const [name, viewport] of Object.entries(SIZES)) {
  test.describe(name, () => {
    test.use({ viewport });

    const check = async (page, what, needed) => {
      await settled(page);
      expect(await overflow(page), `${what} scrolls the page`).toBe(false);
      expect(await smallTargets(page), `${what} small targets`).toEqual([]);
      for (const selector of needed) {
        await expect(page.locator(selector).first(), `${what} ${selector}`).toBeVisible();
        expect(await offScreen(page, selector), `${what} ${selector} off screen`).toBe(0);
      }
    };

    test("gallery and the style sheet", async ({ page }) => {
      await seed(page, [savedArt("cat", "shapes", 5)]);
      await page.goto("/");
      await check(page, "gallery", ["#make", "#howto", "#about", "#version"]);
      await page.locator('[data-art="cat"] .open').click();
      await check(page, "style sheet", ["#pick-squares", "#pick-shapes"]);
    });

    test("painting, with every color and control in reach", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      await openArt(page, "butterfly", "shapes");
      await check(page, "painter", ["#back", "#find", "#fit", ".stage", "#version"]);
      // the palette may scroll sideways on a phone, but never the page, and every swatch is a real target
      const swatches = await page.locator(".swatch").count();
      expect(swatches).toBe((await state(page)).picture.colors);
      await paintSpots(page, 3);
      expect(await overflow(page)).toBe(false);
    });

    test("a big photo puzzle with sixteen colors", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      await makeFromPhoto(page, { style: "squares", detail: 70, more: 6 });
      await check(page, "big painter", ["#back", "#find", ".stage"]);
      await page.locator(".swatch").last().click();
      await expect(page.locator(".swatch").last()).toBeInViewport();
    });

    test("make one", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      await page.locator("#make").click();
      await check(page, "maker", ["#maker-back", "label.filebtn"]);
      await page.locator("#photo").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: (await import("./raster.js")).png((await import("./raster.js")).photo(300, 500, 2)) });
      await expect(page.locator("#make-it")).toBeEnabled();
      await check(page, "maker with a photo", ["#maker-back"]);
      // the controls below the fold are reached by scrolling the maker, not the page
      await page.locator("#make-it").scrollIntoViewIfNeeded();
      await expect(page.locator("#make-it")).toBeInViewport();
      expect(await overflow(page)).toBe(false);
    });

    test("done", async ({ page }) => {
      await seed(page, [savedArt("rocket", "shapes")]);
      await page.goto("/");
      await page.locator('[data-art="rocket"] .open').click();
      await page.locator("#pick-shapes").click();
      await check(page, "done", ["#done-back", "#again", ".finished"]);
    });

    test("about reaches its last line by scrolling the sheet", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      await page.locator("#about").click();
      expect(await smallTargets(page)).toEqual([]);
      await page.locator(".maker-mark").scrollIntoViewIfNeeded();
      await expect(page.locator(".maker-mark")).toBeInViewport();
      await page.locator("#close").scrollIntoViewIfNeeded();
      await expect(page.locator("#close")).toBeInViewport();
    });
  });
}

// the phone, the smallest phone and the ipad, for the marks a finished picture or color gets
const MARKS = { "phone portrait": SIZES["phone portrait"], "short phone": { width: 360, height: 640 }, "ipad portrait": SIZES["ipad portrait"] };
const box = (page, selector) => page.locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
for (const [name, viewport] of Object.entries(MARKS)) {
  test.describe(name, () => {
    test.use({ viewport });

    test("a done badge is the same small mark as a percent badge, and the cards stay even", async ({ page }) => {
      await seed(page, [savedArt("cat", "shapes"), savedArt("puppy", "shapes", 5)]);
      await page.goto("/");
      await settled(page);
      const done = await box(page, '[data-art="cat"] .badge.done'), part = await box(page, '[data-art="puppy"] .badge');
      expect(Math.abs(done.height - part.height), `done ${done.width}x${done.height}, percent ${part.width}x${part.height}`).toBeLessThanOrEqual(1);
      expect(done.width).toBeLessThan(60);
      const cat = await box(page, '[data-art="cat"] .open'), puppy = await box(page, '[data-art="puppy"] .open');
      expect(Math.abs(cat.height - puppy.height)).toBeLessThanOrEqual(1);
    });

    test("a finished color keeps its swatch size and the picture stays put", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      await openArt(page, "strawberry", "shapes");
      const spots = await todo(page);
      const counts = new Map();
      for (const s of spots) counts.set(s.color, (counts.get(s.color) ?? 0) + 1);
      const [color] = [...counts].sort((a, b) => a[1] - b[1])[0];
      await choose(page, color);
      await settled(page);
      const swatch = `.swatch[data-color="${color}"]`;
      const before = { stage: await box(page, ".stage"), palette: await box(page, ".palette"), swatch: await box(page, swatch) };
      for (const s of spots.filter((x) => x.color === color)) await tapSpot(page, s.id);
      await expect(page.locator(`${swatch} .tick`)).toBeVisible();
      await settled(page);
      const after = { stage: await box(page, ".stage"), palette: await box(page, ".palette"), swatch: await box(page, swatch) };
      expect(after.swatch.width).toBeCloseTo(before.swatch.width, 0);
      expect(after.swatch.height).toBeCloseTo(before.swatch.height, 0);
      expect(after.swatch.height).toBeCloseTo(58, 0);
      expect(after.palette.height).toBeCloseTo(before.palette.height, 0);
      expect(after.stage).toEqual(before.stage);
      // the tick sits on the swatch, inside the palette, not cut off by it
      const tick = await box(page, `${swatch} .tick`);
      expect(tick.y + tick.height).toBeLessThanOrEqual(after.palette.y + after.palette.height);
    });
  });
}

// the narrowest phones: back, progress, whole picture and find one stay on one row, each button at
// the size it has on an ipad, and nothing runs under anything else
for (const viewport of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 375, height: 667 }, { width: 390, height: 844 }]) {
  test(`the paint bar is one row at ${viewport.width} wide, with real targets`, async ({ page }) => {
    const bar = () => page.locator(".paintbar > *").evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      // where the shown words really are, which can run past the box they sit in. words kept only
      // for a screen reader sit in a 1px box and are not drawn
      let inkLeft = r.left, inkRight = r.right;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.getBoundingClientRect().width <= 1) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        inkLeft = Math.min(inkLeft, t.left);
        inkRight = Math.max(inkRight, t.right);
      }
      return { id: el.id, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, inkLeft, inkRight };
    }));
    await page.setViewportSize(SIZES["ipad portrait"]);
    // nearly done, so the progress reads two digits
    await seed(page, [savedArt("cat", "squares", 570)]);
    await page.goto("/");
    await openArt(page, "cat", "squares");
    await expect(page.locator("#progress")).toHaveText(/^\d\d% painted$/);
    await settled(page);
    const normal = await bar();
    await page.setViewportSize(viewport);
    await settled(page);
    const parts = await bar();
    expect(parts.map((p) => p.id)).toEqual(["back", "progress", "fit", "find"]);
    // every part overlaps every other one up and down: one row
    expect(Math.max(...parts.map((p) => p.top))).toBeLessThan(Math.min(...parts.map((p) => p.bottom)));
    expect(Math.max(...parts.map((p) => p.right))).toBeLessThanOrEqual(viewport.width);
    // the buttons keep their size: none squeezed, none grown onto two lines
    for (const [i, p] of parts.entries()) {
      if (p.id === "progress") continue;
      expect(Math.abs(p.width - normal[i].width), `${p.id} width ${p.width} against ${normal[i].width}`).toBeLessThanOrEqual(1);
      expect(Math.abs(p.height - normal[i].height), `${p.id} height ${p.height} against ${normal[i].height}`).toBeLessThanOrEqual(1);
    }
    // left to right, nothing runs under its neighbor, words included
    for (let i = 1; i < parts.length; i++) {
      const a = parts[i - 1], b = parts[i];
      expect(Math.max(a.right, a.inkRight), `${a.id} runs under ${b.id}`).toBeLessThanOrEqual(Math.min(b.left, b.inkLeft) + 0.5);
    }
    expect(await smallTargets(page)).toEqual([]);
    expect(await overflow(page)).toBe(false);
    // the progress and find one read in full, nothing cut off
    for (const s of ["#progress", "#find"]) expect(await page.locator(s).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), s).toBe(true);
    // a screen reader still hears the whole "98% painted", even where the word is not drawn
    expect(await page.locator("#progress").ariaSnapshot()).toMatch(/\b\d\d% painted\b/);
  });
}

// on a phone the tray shows only some of the colors: the one picked for you is always in view
for (const [name, viewport] of Object.entries({ "phone portrait": SIZES["phone portrait"], "short phone": { width: 360, height: 640 } })) {
  test.describe(name, () => {
    test.use({ viewport });

    /** the chosen swatch sits wholly inside the part of the tray that can be seen */
    const chosenShown = (page) => page.evaluate(() => {
      const tray = document.querySelector(".palette").getBoundingClientRect();
      const s = document.querySelector('.swatch[aria-pressed="true"]').getBoundingClientRect();
      return s.left >= tray.left - 0.5 && s.right <= tray.right + 0.5 ? "shown" : `swatch ${Math.round(s.left)}-${Math.round(s.right)}, tray ${Math.round(tray.left)}-${Math.round(tray.right)}`;
    });

    test("the color picked for you is in view in the tray, when a picture opens and when the next one is picked", async ({ page }) => {
      // a picture started earlier, with its first colors done, opens on a later one
      await seed(page, [savedArt("cat", "squares", 570)]);
      await page.goto("/");
      const wave = PACK.find((p) => p.id === "great-wave");
      for (const style of ["squares", "shapes"]) {
        await page.locator(`[data-pack="${wave.id}"] .open`).click();
        // made once already: its sheet offers to make it new
        if (style === "shapes") await page.locator("#pack-new").click();
        await expect(page.locator("#make-it")).toBeEnabled();
        await page.locator(`#style-${style}`).click();
        await expect(page.locator("#make-it")).toBeEnabled();
        await expect(page.locator("#spots")).toContainText("spots");
        await page.locator("#make-it").click();
        await expect(page.locator(".painter")).toBeVisible();
        expect((await state(page)).selected, `the wave in ${style} starts past what a phone tray shows`).toBeGreaterThan(4);
        expect(await chosenShown(page), `the wave in ${style}`).toBe("shown");
        await page.locator("#back").click();
      }
      for (const [art, style] of [["rocket", "squares"], ["owl", "shapes"], ["turtle", "squares"], ["cat", "squares"]]) {
        await openArt(page, art, style);
        expect(await chosenShown(page), `${art} ${style}`).toBe("shown");
        await page.locator("#back").click();
      }
      // finishing the color picks the next one for you, and that one is brought into view too
      await openArt(page, "rocket", "shapes");
      await page.locator(".palette").evaluate((el) => (el.scrollLeft = el.scrollWidth));
      const color = (await state(page)).selected;
      for (const s of (await todo(page)).filter((x) => x.color === color)) await tapSpot(page, s.id);
      await expect.poll(async () => (await state(page)).selected).not.toBe(color);
      expect(await chosenShown(page), "the next color").toBe("shown");
    });
  });
}

/** the tray and every swatch in it, as drawn */
const tray = (page) => page.evaluate(() => {
  const el = document.querySelector(".palette"), r = el.getBoundingClientRect();
  const box = (b) => ({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height });
  return {
    box: box(r),
    swipes: el.scrollWidth > el.clientWidth + 1,
    swatches: [...el.querySelectorAll(".swatch")].map((s) => box(s.getBoundingClientRect())),
  };
});

/** the swatches grouped into the rows they sit on (the picked one sits a few px higher) */
const rowsOf = (swatches) => {
  const rows = [];
  for (const s of [...swatches].sort((a, b) => a.top - b.top || a.left - b.left)) {
    const row = rows.find((r) => Math.abs(r[0].top - s.top) <= 8);
    if (row) row.push(s);
    else rows.push([s]);
  }
  return rows;
};

/** every color is in reach with no swipe: each swatch wholly inside a tray no wider than the screen,
 * a real target and round, every row of a wrapped tray centered, and the board and its buttons on screen */
async function inReach(page, what) {
  await settled(page);
  const t = await tray(page), width = page.viewportSize().width;
  expect(t.swipes, `${what}: the tray needs a swipe`).toBe(false);
  expect(t.box.right, `${what}: tray ${Math.round(t.box.width)} wide on a screen ${width} wide`).toBeLessThanOrEqual(width + 0.5);
  for (const [i, s] of t.swatches.entries()) {
    const at = `${what} color ${i + 1} at ${Math.round(s.left)}-${Math.round(s.right)}, tray ${Math.round(t.box.left)}-${Math.round(t.box.right)}`;
    expect(s.left, at).toBeGreaterThanOrEqual(t.box.left - 0.5);
    expect(s.right, at).toBeLessThanOrEqual(t.box.right + 0.5);
    expect(s.top, at).toBeGreaterThanOrEqual(t.box.top - 0.5);
    expect(s.bottom, at).toBeLessThanOrEqual(t.box.bottom + 0.5);
    expect(Math.min(s.width, s.height), `${at}: ${s.width}x${s.height}`).toBeGreaterThanOrEqual(44);
    // still a round crayon, not squashed
    expect(Math.abs(s.width - s.height), at).toBeLessThanOrEqual(1);
  }
  const rows = rowsOf(t.swatches);
  if (rows.length > 1)
    for (const [i, row] of rows.entries()) {
      const left = Math.min(...row.map((s) => s.left)) - t.box.left, right = t.box.right - Math.max(...row.map((s) => s.right));
      expect(Math.abs(left - right), `${what}: row ${i + 1} sits ${Math.round(left)}px from the left, ${Math.round(right)}px from the right`).toBeLessThanOrEqual(1);
    }
  expect(await smallTargets(page), what).toEqual([]);
  expect(await overflow(page), what).toBe(false);
  for (const s of [".palette", ".stage", "#back", "#fit", "#find"]) expect(await offScreen(page, s), `${what}: ${s} off screen`).toBe(0);
  return { ...t, rows };
}

/** a famous picture through the maker, in a style */
async function makeWave(page, style) {
  const wave = PACK.find((p) => p.id === "great-wave");
  await page.locator(`[data-pack="${wave.id}"] .open`).click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator(`#style-${style}`).click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#spots")).toContainText("spots");
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
}

// on a phone a child who never swipes the tray still reaches every color: the tray wraps or its
// swatches shrink, never below a real target, and the picture keeps the whole width of the board
for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("every color is in the tray without a swipe, at a size a finger can hit, and the picture keeps its size", async ({ page }) => {
      await seed(page);
      await page.goto("/");
      const reach = async (what, colors) => {
        const t = await inReach(page, what);
        expect(t.swatches.length, what).toBe(colors);
        // a wider tray costs only height the picture did not need: it still fills the board's width
        const s = await state(page), stage = await page.locator(".stage").boundingBox();
        expect(Math.abs(s.view.fitScale * s.picture.w - stage.width * 0.96), `${what}: picture ${s.view.fitScale * s.picture.w} wide on a board ${stage.width} wide`).toBeLessThanOrEqual(1);
      };
      for (const [art, style] of [["cat", "squares"], ["rainbow", "shapes"]]) {
        await openArt(page, art, style);
        await reach(`${art} ${style}`, (await state(page)).picture.colors);
        await page.locator("#back").click();
      }
      await makeWave(page, "squares");
      expect((await state(page)).picture.colors).toBe(10);
      await reach("the big wave", 10);
      await page.locator("#back").click();
      await makeFromPhoto(page, { style: "squares", more: 6 });
      expect((await state(page)).picture.colors).toBe(16);
      await reach("a photo with sixteen colors", 16);
    });
  });
}

// a phone turned on its side and back, with a tray on more than one row: the tray and the board
// follow the screen each way, nothing is left wider than it
for (const [what, phone, open] of [
  ["the big wave", { width: 375, height: 667 }, (page) => makeWave(page, "squares")],
  ["a photo with sixteen colors", { width: 390, height: 844 }, (page) => makeFromPhoto(page, { style: "squares", more: 6 })],
]) {
  test(`turning the phone on its side and back with ${what} keeps the tray and the board on screen`, async ({ page }) => {
    await page.setViewportSize(phone);
    await seed(page);
    await page.goto("/");
    await open(page);
    const side = { width: phone.height, height: phone.width };
    expect((await inReach(page, `${what} at ${phone.width}x${phone.height}`)).rows.length, "the tray is on more than one row").toBeGreaterThan(1);
    for (const [i, viewport] of [side, phone, side, phone].entries()) {
      await page.setViewportSize(viewport);
      const at = `${what}, turn ${i + 1}, ${viewport.width}x${viewport.height}`;
      // the tray settles to the new width, and does not stay at the old one
      await expect.poll(async () => Math.round((await tray(page)).box.width), { message: at }).toBe(viewport.width);
      await inReach(page, at);
      const stage = await page.locator(".stage").boundingBox();
      expect(stage.width, at).toBeLessThanOrEqual(viewport.width);
    }
  });
}

// on its side a phone's picture is held by the board's height, so every row of tray costs picture:
// where one row of crayons a finger can hit fits, the tray is one row, and where it does not, the
// rows are no bigger than they need to be
test("on a phone turned on its side, sixteen colors keep to one row where they fit, and stay small where they wrap", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await seed(page);
  await page.goto("/");
  await makeFromPhoto(page, { style: "squares", more: 6 });
  expect((await state(page)).picture.colors).toBe(16);
  const wide = await inReach(page, "16 colors at 844x390");
  expect(wide.rows.length, "one row at 844x390").toBe(1);
  await page.setViewportSize({ width: 667, height: 375 });
  await expect.poll(async () => Math.round((await tray(page)).box.width)).toBe(667);
  const narrow = await inReach(page, "16 colors at 667x375");
  expect(narrow.rows.length, "two rows at 667x375").toBe(2);
  for (const s of narrow.swatches) expect(s.width, "a wrapped crayon on its side").toBeLessThanOrEqual(48.5);
});

// zoomed in on a phone, a child can drag the picture as far as they like and it stays on the board,
// its edge at most a little way in from the board's edge
for (const viewport of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
  test(`two fingers cannot push the picture off the board at ${viewport.width}x${viewport.height}, only a little past its edge`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    await page.goto("/");
    await openArt(page, "cat", "squares");
    const stage = await page.locator(".stage").boundingBox();
    const mid = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
    // zoomed in until the picture is bigger than the board both ways
    for (let i = 0; i < 6; i++) {
      const s = await state(page);
      if (s.view.scale * s.picture.h > stage.height && s.view.scale * s.picture.w > stage.width) break;
      await pinchOut(page, mid);
    }
    /** the empty strip of board on each side of the picture, in css pixels */
    const gaps = () => page.evaluate(() => {
      const b = window.__littlesquaresBoard, c = document.querySelector(".stage canvas").getBoundingClientRect();
      const w = b.p.w * b.scale, h = b.p.h * b.scale;
      return { w, h, cw: c.width, ch: c.height, left: b.ox, top: b.oy, right: c.width - (b.ox + w), bottom: c.height - (b.oy + h) };
    });
    const start = await gaps();
    expect(start.w, "zoomed past the board's width").toBeGreaterThan(start.cw);
    expect(start.h, "zoomed past the board's height").toBeGreaterThan(start.ch);
    const scale = (await state(page)).view.scale;
    // each drag names the sides of the picture it brings onto the board
    for (const [way, by, brought] of [
      ["down", { x: 0, y: 300 }, ["top"]],
      ["right", { x: 300, y: 0 }, ["left"]],
      ["up", { x: 0, y: -300 }, ["bottom"]],
      ["left", { x: -300, y: 0 }, ["right"]],
      ["down and right", { x: 250, y: 250 }, ["top", "left"]],
      ["up and left", { x: -250, y: -250 }, ["bottom", "right"]],
    ]) {
      // far more than the picture is wide or tall, the way a child keeps dragging
      for (let i = 0; i < 8; i++) await slide(page, mid, by);
      const g = await gaps();
      for (const side of ["left", "top", "right", "bottom"])
        expect(g[side], `dragged ${way}, ${Math.round(g[side])}px of empty board at the ${side}`).toBeLessThanOrEqual(32);
      // and it still gets there: that edge of the picture, and so its corners, are on the board
      for (const side of brought) expect(g[side], `dragged ${way}, the picture's ${side} edge is ${Math.round(-g[side])}px off the board`).toBeGreaterThanOrEqual(0);
      expect((await state(page)).view.scale, "a slide does not zoom").toBeCloseTo(scale, 3);
    }
    // the whole-picture button still brings it all back
    await page.locator("#fit").click();
    await expect.poll(async () => { const s = await state(page); return s.view.scale - s.view.fitScale; }).toBeLessThan(0.01);
  });
}

// the ipad already shows every color of a famous picture on one row at full size: it stays that way
test("on the ipad the tray stays one row of full-size crayons", async ({ page }) => {
  await page.setViewportSize(SIZES["ipad portrait"]);
  await seed(page);
  await page.goto("/");
  await makeWave(page, "squares");
  await settled(page);
  const t = await tray(page);
  expect(t.swatches).toHaveLength(10);
  expect(t.swipes).toBe(false);
  // one row: the picked crayon sits a few pixels higher than the rest
  const tops = t.swatches.map((s) => s.top);
  expect(Math.max(...tops) - Math.min(...tops), "one row").toBeLessThanOrEqual(4);
  for (const s of t.swatches) {
    expect(s.width).toBeCloseTo(58, 0);
    expect(s.height).toBeCloseTo(58, 0);
  }
});

test("turning the tablet while painting keeps the paint and the picture on screen", async ({ page }) => {
  await seed(page);
  await page.setViewportSize(SIZES["ipad portrait"]);
  await page.goto("/");
  await openArt(page, "puppy", "shapes");
  await paintSpots(page, 5);
  const before = await state(page);
  await page.setViewportSize(SIZES["ipad landscape"]);
  await expect.poll(async () => (await state(page)).view.fitScale).not.toBe(before.view.fitScale);
  const after = await state(page);
  expect(after.picture.filled).toBe(5);
  expect(after.selected).toBe(before.selected);
  expect(await overflow(page)).toBe(false);
  await expect(page.locator("#find")).toBeInViewport();
  await expect(page.locator(".swatch").first()).toBeInViewport();
  await paintSpots(page, 2);
  expect((await state(page)).picture.filled).toBe(7);
});

test("swatches say their number and their state in words, not only in color", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  await openArt(page, "sun", "squares");
  const labels = await page.locator(".swatch").evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.getAttribute("aria-label")]));
  labels.forEach(([text, label], i) => {
    expect(text).toBe(String(i + 1));
    expect(label).toMatch(new RegExp(`^color ${i + 1}, \\d+ left$`));
  });
});
