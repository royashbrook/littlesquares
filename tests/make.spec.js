import { test, expect } from "./fixtures.js";
import { choose, makeFromPhoto, paintSpots, pinchOut, pointOf, PREFIX, slide, state, tapSpot, todo } from "./helpers.js";
import { photo, png } from "./raster.js";

for (const style of ["squares", "shapes"]) {
  test(`a photo becomes a ${style} puzzle through the real file input, and paints`, async ({ page }) => {
    await page.goto("/");
    await makeFromPhoto(page, { style, more: 2 });
    const made = await state(page);
    expect(made.picture.kind).toBe("photo");
    expect(made.picture.style).toBe(style);
    expect(made.picture.colors).toBeLessThanOrEqual(12);
    expect(made.picture.colors).toBeGreaterThanOrEqual(6);
    if (style === "squares") expect(made.picture.spots).toBe(made.picture.w * made.picture.h);
    expect(await paintSpots(page, 8)).toBe(8);
    expect((await state(page)).picture.filled).toBe(8);
    // it is in the gallery with its progress, and comes back after a reload
    await page.locator("#back").click();
    await expect(page.locator("#mine .tile")).toHaveCount(1);
    await page.reload();
    await expect(page.locator("#mine .tile")).toHaveCount(1);
    await page.locator("#mine .open").click();
    expect((await state(page)).picture.filled).toBe(8);
  });
}

test("the preview counts its spots, and more detail means more spots", async ({ page }) => {
  await page.goto("/");
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png(photo(400, 400, 5)) });
  const count = async () => {
    await expect(page.locator("#make-it")).toBeEnabled();
    return Number((await page.locator("#spots").textContent()).match(/(\d+) spots/)[1]);
  };
  await page.locator("#style-squares").click();
  await page.locator("#detail").fill("0");
  expect(await count()).toBe(16 * 16);
  await page.locator("#detail").fill("100");
  expect(await count()).toBe(200 * 200);
  await page.locator("#style-shapes").click();
  await page.locator("#detail").fill("0");
  const low = await count();
  await page.locator("#detail").fill("100");
  expect(await count()).toBeGreaterThan(low * 4);
});

/** makes the biggest previews and returns how long the page's own clock stood still meanwhile, in
 * total over every stretch longer than 50ms: that is time the screen was frozen. a total, not the
 * single longest stretch, so one stray garbage-collection pause cannot decide the test */
async function stillest(page) {
  await page.goto("/");
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png(photo(640, 640, 9)) });
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator("#more").click();
  await page.locator("#more").click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.evaluate(() => {
    window.__stalled = 0;
    let last = performance.now();
    window.__ticker = setInterval(() => {
      const now = performance.now();
      if (now - last > 50) window.__stalled += now - last;
      last = now;
    }, 4);
  });
  // twelve big previews: on the page each one is a stall, so the yardstick grows with the work,
  // while a stray pause stays one pause
  for (const style of ["shapes", "squares", "shapes", "squares"])
    for (const detail of ["100", "90", "80"]) {
      await page.locator(`#style-${style}`).click();
      await page.locator("#detail").fill(detail);
      await expect(page.locator("#make-it")).toBeEnabled();
    }
  return page.evaluate(() => { clearInterval(window.__ticker); return window.__stalled; });
}

test("the preview is made off the page, so the screen never freezes while it is made", async ({ page, browser }) => {
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.__workers = 0;
    window.Worker = class extends Real {
      constructor(...args) {
        super(...args);
        window.__workers++;
      }
    };
  });
  const withWorker = await stillest(page);
  expect(await page.evaluate(() => window.__workers)).toBeGreaterThan(0);
  // the yardstick: the same previews in the same run on the same machine, with no worker to be had,
  // so the engine runs on the page. a slow machine makes both slower; the worker still has to win
  // by a wide margin
  const other = await browser.newContext({ viewport: page.viewportSize() });
  await other.addInitScript(() => { window.Worker = undefined; });
  const without = await stillest(await other.newPage());
  await other.close();
  const said = `the page stood still for ${Math.round(withWorker)}ms in all with the worker, ${Math.round(without)}ms without`;
  console.log(said);
  // six big previews made on the page freeze it every time; that has to show, or there is nothing to compare
  expect(without, `${said}: the engine on the page should be a real stall to compare against`).toBeGreaterThan(300);
  expect(withWorker, said).toBeLessThan(without / 3);
  // and what it made is a real puzzle that paints
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
  expect(await paintSpots(page, 3)).toBe(3);
});

test("a preview worker that never answers does not leave the screen stuck", async ({ page }) => {
  await page.addInitScript(() => {
    window.__jobs = 0;
    // a worker that takes every job and never replies
    window.Worker = class {
      constructor() { this.onmessage = null; this.onerror = null; }
      postMessage() { window.__jobs++; }
      terminate() {}
      addEventListener() {}
      removeEventListener() {}
    };
  });
  await page.goto("/");
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png(photo(400, 400, 6)) });
  // the page makes it itself once the worker has had its chance
  await expect(page.locator("#make-it")).toBeEnabled({ timeout: 15000 });
  expect(await page.evaluate(() => window.__jobs)).toBeGreaterThan(0);
  await expect(page.locator("#spots")).toContainText("spots");
  // and it keeps working after that, without waiting on the silent worker again
  await page.locator("#style-squares").click();
  await page.locator("#detail").fill("0");
  await expect(page.locator("#spots")).toContainText("256 spots", { timeout: 3000 });
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
});

test("a photo that cannot be opened leaves the one already picked working", async ({ page }) => {
  await page.goto("/");
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png(photo(400, 300, 4)) });
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator("#photo").setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("this is not a picture") });
  await expect(page.locator(".choose .note")).toContainText("could not be opened");
  // the first photo is still there: the square still moves over it, the preview still follows the
  // controls, and it still makes
  await page.locator("#closer").fill("1.6");
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator("#style-squares").click();
  await page.locator("#detail").fill("0");
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#spots")).toContainText("256 spots");
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
  expect((await state(page)).picture.spots).toBe(256);
});

test("the photo itself is never stored, only the numbered puzzle", async ({ page }) => {
  await page.goto("/");
  await makeFromPhoto(page, { style: "shapes", width: 640, height: 480 });
  await page.locator("#back").click();
  const stored = await page.evaluate(async () => {
    const values = [];
    for (const store of [localStorage, sessionStorage]) for (let i = 0; i < store.length; i++) values.push([store.key(i), store.getItem(store.key(i))]);
    const cached = [];
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) cached.push(req.url);
    const dbs = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [];
    return { values, cached, dbs };
  });
  for (const [key, value] of stored.values) {
    expect(value, key).not.toMatch(/data:|blob:|image\/|base64,/);
  }
  const pics = stored.values.filter(([k]) => k.startsWith(PREFIX));
  expect(pics).toHaveLength(1);
  const saved = JSON.parse(pics[0][1]);
  expect(Object.keys(saved).sort()).toEqual(["art", "created", "filled", "h", "id", "kind", "labels", "n", "palette", "style", "updated", "v", "w"]);
  // a few colors and runs of numbers, far smaller than the photo's own pixels
  expect(pics[0][1].length).toBeLessThan(640 * 480 / 4);
  expect(stored.cached.filter((u) => /^(blob|data):/.test(u))).toEqual([]);
  expect(stored.dbs).toEqual([]);
  // and nothing on the page holds it as an image either: the only images are the famous pictures'
  // tiles, each one of the game's own files from this origin
  const imgs = await page.evaluate(() => [...document.querySelectorAll("img")].map((e) => ({ src: e.src, tile: !!e.closest("#famous [data-pack]") })));
  for (const { src, tile } of imgs) {
    expect(tile, src).toBe(true);
    expect(src).toMatch(new RegExp(`^${new URL(page.url()).origin}/assets/[a-z0-9-]+-thumb-[\\w-]+\\.webp$`));
  }
});

test("delete asks first, then the picture is gone", async ({ page }) => {
  await page.goto("/");
  await makeFromPhoto(page, { style: "squares" });
  await page.locator("#back").click();
  await expect(page.locator("#mine .tile")).toHaveCount(1);
  const id = await page.locator("#mine .tile").getAttribute("data-id");
  await page.locator("#mine .del").click();
  await expect(page.locator("dialog[open]")).toContainText("Delete this picture?");
  await page.locator("#close").click();
  await expect(page.locator("#mine .tile")).toHaveCount(1);
  await page.locator("#mine .del").click();
  await page.locator("#confirm-delete").click();
  await expect(page.locator("#mine")).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), PREFIX + id)).toBeNull();
  await page.reload();
  await expect(page.locator("#mine")).toHaveCount(0);
});

test("at the top of the detail range, pinch and slide reach any corner and fill it", async ({ page }) => {
  await page.goto("/");
  await makeFromPhoto(page, { style: "squares", detail: 100 });
  const made = await state(page);
  expect(made.picture.w).toBe(200);
  expect(made.picture.spots).toBe(40000);
  // at full zoom one cell is comfortably bigger than a finger
  expect(made.view.maxScale).toBeGreaterThanOrEqual(44);
  const spots = await todo(page);
  const corner = spots.find((s) => s.x === 199 && s.y === 199);
  const origin = spots.find((s) => s.x === 0 && s.y === 0);

  // pinch out over the bottom right corner until the zoom stops growing
  for (let i = 0; i < 10 && (await state(page)).view.scale < made.view.maxScale - 0.01; i++) await pinchOut(page, await pointOf(page, corner.id));
  expect((await state(page)).view.scale).toBeCloseTo(made.view.maxScale, 1);
  // the pinch painted nothing
  expect((await state(page)).picture.filled).toBe(0);
  const box = await page.locator(".stage").boundingBox();
  const inside = (p) => p.x > box.x + 4 && p.x < box.x + box.width - 4 && p.y > box.y + 4 && p.y < box.y + box.height - 4;
  expect(inside(await pointOf(page, corner.id))).toBe(true);
  await choose(page, corner.color);
  await tapSpot(page, corner.id);
  expect((await state(page)).picture.filled).toBe(1);
  expect((await state(page)).lastTap).toBe("filled");

  // slide all the way over to the top left corner at the same zoom
  for (let i = 0; i < 40 && !inside(await pointOf(page, origin.id)); i++)
    await slide(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, { x: box.width * 0.4, y: box.height * 0.4 });
  expect(inside(await pointOf(page, origin.id))).toBe(true);
  expect((await state(page)).view.scale).toBeCloseTo(made.view.maxScale, 1);
  await choose(page, origin.color);
  await tapSpot(page, origin.id);
  expect((await state(page)).picture.filled).toBe(2);
});
