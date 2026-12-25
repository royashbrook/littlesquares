import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { test, expect } from "./fixtures.js";
import { PREFIX, SIZES, choose, overflow, paintSpots, seed, settled, smallTargets, state, tapSpot, todo } from "./helpers.js";
import { PACK, packSaveId } from "../src/content/pack.ts";
import { makePuzzle } from "../src/engine/puzzle.ts";
import { toSave } from "../src/engine/save.ts";
import { photo } from "./raster.js";

const first = PACK[0];

/** a famous picture's puzzle, saved before the page's own scripts run */
function savedPack(id, paint = "all") {
  const puzzle = makePuzzle(photo(400, 400, 6), { style: "shapes", colors: 8, detail: 0.2 });
  const filled = new Uint8Array(puzzle.regions.length);
  if (paint === "all") filled.fill(1);
  else for (let i = 0; i < paint; i++) filled[i] = 1;
  return [PREFIX + packSaveId(id), toSave({ id: packSaveId(id), kind: "pack", art: id, puzzle, filled, created: 1, updated: 2 })];
}

/** a famous picture from its gallery tile, through the maker, made into a puzzle */
async function makePack(page, id, { detail = null } = {}) {
  await page.locator(`[data-pack="${id}"] .open`).click();
  await expect(page.locator(".maker")).toBeVisible();
  await expect(page.locator("#make-it")).toBeEnabled();
  if (detail !== null) {
    await page.locator("#detail").fill(String(detail));
    await expect(page.locator("#make-it")).toBeEnabled();
  }
  await expect(page.locator("#spots")).toContainText("spots");
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
}

test("the famous pictures are a group of their own, beside ours and the player's", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  await expect(page.locator(".shelf h2")).toHaveText(["Our pictures", "Famous pictures"]);
  await expect(page.locator("#famous .tile")).toHaveCount(PACK.length);
  await expect(page.locator("#ours .tile")).toHaveCount(12);
  for (const p of PACK) await expect(page.locator(`[data-pack="${p.id}"] .tilename`)).toHaveText(p.name);
  // tiles are small pictures that load as they come into view
  const imgs = page.locator("#famous img.art");
  await expect(imgs).toHaveCount(PACK.length);
  expect(await imgs.evaluateAll((els) => els.every((e) => e.loading === "lazy"))).toBe(true);
  // and every one of them really shows its picture once it is in view: none is blank or refused
  for (const p of PACK) {
    const img = page.locator(`[data-pack="${p.id}"] img.art`);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((e) => e.complete && e.naturalWidth), { message: p.id }).toBe(160);
  }
  // and a made photo is still its own group, above
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: (await import("./raster.js")).png(photo(300, 300, 2)) });
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator("#make-it").click();
  await page.locator("#back").click();
  await expect(page.locator(".shelf h2")).toHaveText(["Your pictures", "Our pictures", "Famous pictures"]);
  await expect(page.locator("#mine .tile")).toHaveCount(1);
});

test("a famous picture opens in the maker with its credit, keeps the detail control, and paints", async ({ page }) => {
  const refused = [];
  page.on("console", (m) => { if (/content security policy|refused to/i.test(m.text())) refused.push(m.text()); });
  page.on("pageerror", (e) => refused.push(String(e)));
  await seed(page);
  await page.goto("/");
  await page.locator(`[data-pack="${first.id}"] .open`).click();
  await expect(page.locator(".maker .wordmark")).toHaveText(first.name);
  await expect(page.locator("#credit")).toContainText(first.creator);
  await expect(page.locator("#credit")).toContainText(first.from);
  await expect(page.locator("#credit")).toContainText(/public domain/);
  // no photo to pick: the picture is already there
  await expect(page.locator("#photo")).toHaveCount(0);
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#detail")).toHaveValue("35");
  const at35 = Number((await page.locator("#spots").textContent()).match(/\d+/)[0]);
  await page.locator("#detail").fill("5");
  await expect(page.locator("#spots")).not.toHaveText(new RegExp(`^${at35} spots`));
  await expect(page.locator("#spots")).toContainText("spots");
  const at5 = Number((await page.locator("#spots").textContent()).match(/\d+/)[0]);
  expect(at5).toBeLessThan(at35);
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
  const s = await state(page);
  expect(s.picture).toMatchObject({ id: packSaveId(first.id), kind: "pack", art: first.id, spots: at5, filled: 0 });
  expect(await paintSpots(page, 4)).toBe(4);
  expect((await state(page)).picture.filled).toBe(4);
  expect(refused).toEqual([]);
});

test("painting on a famous picture is still there after a reload, and making it new starts fresh", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  const p = PACK[3];
  await makePack(page, p.id);
  const made = (await state(page)).picture;
  await paintSpots(page, 5);
  const shown = (await page.locator("#progress").textContent()).match(/^(\d+)% painted$/)[1];
  await page.locator("#back").click();
  await expect(page.locator(`[data-pack="${p.id}"] .badge`)).toBeVisible();
  // the tile shows the painting so far instead of the picture
  await expect(page.locator(`[data-pack="${p.id}"] canvas`)).toHaveCount(1);
  await page.reload();
  await expect(page.locator(`[data-pack="${p.id}"] .badge`)).toHaveText(`${shown}%`);
  await page.locator(`[data-pack="${p.id}"] .open`).click();
  await expect(page.locator(".sheet-title")).toHaveText(p.name);
  await expect(page.locator("dialog .credit")).toContainText(p.creator);
  await page.locator("#pack-keep").click();
  await expect(page.locator(".painter")).toBeVisible();
  expect((await state(page)).picture).toMatchObject({ id: made.id, kind: "pack", spots: made.spots, filled: 5 });
  // a new puzzle of the same picture, with other detail, replaces it and starts with no paint
  await page.locator("#back").click();
  await page.locator(`[data-pack="${p.id}"] .open`).click();
  await page.locator("#pack-new").click();
  await expect(page.locator(".maker .wordmark")).toHaveText(p.name);
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator("#detail").fill("70");
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#spots")).toContainText("spots");
  await page.locator("#make-it").click();
  const fresh = (await state(page)).picture;
  expect(fresh.filled).toBe(0);
  expect(fresh.spots).toBeGreaterThan(made.spots);
  await page.reload();
  expect((await state(page)).pictures.filter((e) => e.art === p.id)).toEqual([{ id: made.id, kind: "pack", art: p.id, spots: fresh.spots, filled: 0 }]);
});

test("a famous picture made but not painted yet says it is ready to paint, and its button says start", async ({ page }) => {
  const p = PACK[2];
  await seed(page, [savedPack(p.id, 0)]);
  await page.goto("/");
  // its card shows the picture with no number, the way an unmade one does
  await expect(page.locator(`[data-pack="${p.id}"] img.art`)).toHaveCount(1);
  await expect(page.locator(`[data-pack="${p.id}"] .badge`)).toHaveCount(0);
  await page.locator(`[data-pack="${p.id}"] .open`).click();
  await expect(page.locator(".packpick span")).toHaveText("ready to paint");
  await expect(page.locator("#pack-keep")).toHaveText("Start painting");
  await page.locator("#pack-keep").click();
  await expect(page.locator(".painter")).toBeVisible();
  // once something is painted it is a picture to keep painting
  await paintSpots(page, 1);
  await page.locator("#back").click();
  await expect(page.locator(`[data-pack="${p.id}"] .badge`)).toHaveText(/^\d+%$/);
  await page.locator(`[data-pack="${p.id}"] .open`).click();
  await expect(page.locator(".packpick span")).toHaveText(/^\d+% painted$/);
  await expect(page.locator("#pack-keep")).toHaveText("Keep painting");
});

test("every famous picture is credited in the about sheet, and a finished one says what it is", async ({ page }) => {
  const p = PACK[PACK.length - 1];
  await seed(page, [savedPack(p.id)]);
  await page.goto("/");
  await page.locator("#about").click();
  await page.locator("#credits").click();
  await expect(page.locator(".sheet-title")).toHaveText("Picture credits");
  const rows = page.locator(".credits li");
  await expect(rows).toHaveCount(PACK.length);
  for (const q of PACK) {
    const row = page.locator(`.credits li[data-pack="${q.id}"]`);
    await expect(row).toContainText(q.title);
    await expect(row).toContainText(q.creator);
    await expect(row).toContainText(decodeURI(q.source));
    if (q.terms) await expect(row).toContainText(q.terms);
  }
  // the source pages are named, never linked: nothing here leads a child off to another site
  await expect(page.locator(".credits a")).toHaveCount(0);
  await page.locator("#close").click();
  await expect(page.locator(".sheet-title")).toHaveText("Little Squares");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator(`[data-pack="${p.id}"] .badge.done`)).toBeVisible();
  await page.locator(`[data-pack="${p.id}"] .open`).click();
  await expect(page.locator("#pack-keep")).toHaveText("See it");
  await page.locator("#pack-keep").click();
  await expect(page.locator(".done #credit")).toContainText(p.creator);
  await expect(page.locator(".done #credit")).toContainText(p.title);
});

test("a famous picture's sheets and maker fit a phone and an ipad, with real targets", async ({ page }) => {
  await seed(page, [savedPack(first.id, 3)]);
  for (const viewport of Object.values(SIZES)) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.locator(`[data-pack="${first.id}"] .open`).click();
    await settled(page);
    expect(await smallTargets(page)).toEqual([]);
    await expect(page.locator("#pack-new")).toBeVisible();
    await page.locator("#pack-new").click();
    await expect(page.locator("#make-it")).toBeEnabled();
    await settled(page);
    expect(await overflow(page)).toBe(false);
    expect(await smallTargets(page)).toEqual([]);
    await page.locator("#maker-back").click();
    await page.locator("#about").click();
    await page.locator("#credits").click();
    await settled(page);
    expect(await smallTargets(page)).toEqual([]);
    await page.locator("#close").scrollIntoViewIfNeeded();
    await expect(page.locator("#close")).toBeInViewport();
    expect(await overflow(page)).toBe(false);
  }
});

test.describe("with only the page asking for files", () => {
  test.use({ serviceWorkers: "block" });
  test("launch fetches no full-size famous picture; opening one fetches just that one", async ({ page }) => {
    const asked = [];
    page.on("request", (r) => { if (/\.webp(\?|$)/.test(r.url())) asked.push(new URL(r.url()).pathname); });
    await seed(page);
    await page.goto("/");
    await expect(page.locator("#famous .tile")).toHaveCount(PACK.length);
    await page.locator("#famous .tile").last().scrollIntoViewIfNeeded();
    await settled(page);
    const big = (list) => list.filter((u) => !u.includes("-thumb"));
    expect(big(asked)).toEqual([]);
    expect(asked.length).toBeLessThanOrEqual(PACK.length);
    await page.locator(`[data-pack="${first.id}"] .open`).click();
    await expect(page.locator("#make-it")).toBeEnabled();
    expect(big(asked)).toHaveLength(1);
    expect(big(asked)[0]).toMatch(new RegExp(`/${first.id}-[\\w-]+\\.webp$`));
  });
});

const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

test("after one visit a famous picture opens and paints with the server gone", async ({ page }) => {
  const port = await freePort();
  const server = spawn(process.execPath, ["scripts/serve.mjs"], { env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
  const gone = new Promise((resolve) => server.once("exit", resolve));
  const url = `http://127.0.0.1:${port}/`;
  const p = PACK[1];
  try {
    await expect.poll(() => fetch(url).then((r) => r.ok, () => false), { timeout: 10000 }).toBe(true);
    await seed(page);
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 20000 });
    server.kill();
    await gone;
    await expect.poll(() => fetch(url).then(() => "up", () => "down")).toBe("down");
    await page.reload();
    await makePack(page, p.id);
    const [spot] = await todo(page);
    await choose(page, spot.color);
    await tapSpot(page, spot.id);
    await expect.poll(async () => (await state(page)).picture.filled).toBe(1);
  } finally {
    server.kill();
  }
});
