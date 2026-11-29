import { test, expect } from "./fixtures.js";
import { makeFromPhoto, openArt, paintSpots, PREFIX, savedArt, seed, state } from "./helpers.js";
import { makePuzzle } from "../src/engine/puzzle.ts";
import { toSave } from "../src/engine/save.ts";
import { photo } from "./raster.js";

const KEPT = PREFIX.replace(":pic:", ":kept:");

test("an unreadable save of a built-in is set aside, never written over, when that picture is painted again", async ({ page }) => {
  const [key, good] = savedArt("owl", "squares", 10);
  const future = good.replace('"v":1', '"v":9');
  await seed(page, [[key, future]]);
  await page.goto("/");
  await expect(page.locator(".gallery .note")).toContainText("One picture could not be read");
  await openArt(page, "owl", "squares");
  expect((await state(page)).picture.filled).toBe(0);
  await paintSpots(page, 3);
  await page.locator("#back").click();
  // the old save is exactly as it was, in a slot nothing writes to
  expect(await page.evaluate((k) => localStorage.getItem(k), `${KEPT}b-owl-squares`)).toBe(future);
  const now = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), key));
  expect(now.v).toBe(1);
  await page.reload();
  await expect(page.locator(".gallery .note")).toContainText("One picture could not be read");
  await expect(page.locator('[data-art="owl"] .badge')).toBeVisible();
});

test("when the unreadable save cannot be set aside, the new painting is not saved over it", async ({ page }) => {
  const [key, good] = savedArt("owl", "shapes", 4);
  const future = good.replace('"v":1', '"v":9');
  await seed(page, [[key, future]]);
  await page.addInitScript((kept) => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith(kept)) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    };
  }, KEPT);
  await page.goto("/");
  await openArt(page, "owl", "shapes");
  await paintSpots(page, 2);
  await expect(page.locator(".stage .note")).toContainText("Not saving right now");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(future);
});

test("launch memory stays flat with many top-detail pictures saved", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the heap is read through the chromium devtools protocol");
  const N = 40;
  const made = [1, 2, 3].map((s) => makePuzzle(photo(400, 400, s), { style: "squares", colors: 16, detail: 1 }));
  const saves = Array.from({ length: N }, (_, i) => {
    const puzzle = made[i % 3], id = `p-mem-${i}`;
    const filled = new Uint8Array(puzzle.regions.length);
    for (let k = 0; k < filled.length; k += 5) filled[k] = 1;
    return [PREFIX + id, toSave({ id, kind: "photo", art: null, puzzle, filled, created: i, updated: i })];
  });
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  };
  await page.goto("/");
  await expect(page.locator("#ours .tile")).toHaveCount(12);
  const empty = await heap();
  await page.evaluate((list) => { for (const [k, v] of list) localStorage.setItem(k, v); }, saves);
  await page.reload();
  await expect(page.locator("#mine .tile")).toHaveCount(N);
  await expect(page.locator("#mine .badge").first()).toHaveText("20%");
  const full = await heap();
  const each = (full - empty) / N;
  // a whole 200x200 puzzle held in memory is megabytes; a gallery tile should be a small thumbnail
  expect(each, `${Math.round(each / 1024)} KB of heap per saved picture`).toBeLessThan(256 * 1024);
  // and one opens all the way, built only now
  await page.locator('#mine .tile[data-id="p-mem-0"] .open').click();
  expect((await state(page)).picture.spots).toBe(40000);
  expect((await state(page)).picture.filled).toBe(8000);
});

test("a picture deleted after its saves started failing is gone after a reload too", async ({ page }) => {
  const puzzle = makePuzzle(photo(400, 400, 8), { style: "squares", colors: 8, detail: 0.2 });
  const id = "p-was-saved";
  await seed(page, [[PREFIX + id, toSave({ id, kind: "photo", art: null, puzzle, filled: new Uint8Array(puzzle.regions.length), created: 1, updated: 1 })]]);
  // from here on the store takes no more pictures (it is full), but it can still let one go
  await page.addInitScript((prefix) => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith(prefix)) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    };
  }, PREFIX);
  await page.goto("/");
  await expect(page.locator("#mine .tile")).toHaveCount(1);
  await page.locator("#mine .open").click();
  await paintSpots(page, 3);
  await page.locator("#back").click();
  expect((await state(page)).saved).toBe(false);
  // she deletes it to make room
  await page.locator("#mine .del").click();
  await page.locator("#confirm-delete").click();
  await expect(page.locator("#mine")).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), PREFIX + id)).toBeNull();
  await page.reload();
  await expect(page.locator("#ours .tile")).toHaveCount(12);
  await expect(page.locator("#mine")).toHaveCount(0);
});

test("when its saves and its delete both fail, the painting done since is still there", async ({ page }) => {
  const puzzle = makePuzzle(photo(400, 400, 8), { style: "squares", colors: 8, detail: 0.2 });
  const id = "p-cannot-go";
  await seed(page, [[PREFIX + id, toSave({ id, kind: "photo", art: null, puzzle, filled: new Uint8Array(puzzle.regions.length), created: 1, updated: 1 })]]);
  // the store will neither take this picture nor let it go
  await page.addInitScript((prefix) => {
    const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith(prefix)) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
    Storage.prototype.removeItem = function (k) {
      if (k.startsWith(prefix)) throw new DOMException("blocked", "SecurityError");
      return remove.call(this, k);
    };
  }, PREFIX);
  await page.goto("/");
  await page.locator("#mine .open").click();
  await paintSpots(page, 3);
  await page.locator("#back").click();
  await page.locator("#mine .del").click();
  await page.locator("#confirm-delete").click();
  await expect(page.locator("#notice")).toContainText("could not be deleted");
  await expect(page.locator("#mine .tile")).toHaveCount(1);
  // the three spots painted since the last good save are still here
  await page.locator("#mine .open").click();
  expect((await state(page)).picture.filled).toBe(3);
});

test("text in a picture's slot that this tab did not write is set aside before a save, if it cannot be read", async ({ page }) => {
  const [key, good] = savedArt("owl", "squares", 4);
  await seed(page, [[key, good]]);
  await page.goto("/");
  await openArt(page, "owl", "squares");
  expect((await state(page)).picture.filled).toBe(4);
  // something else writes the slot while the picture is open: another tab, an older version
  await page.evaluate((k) => localStorage.setItem(k, "{not a picture"), key);
  await paintSpots(page, 2);
  await expect.poll(() => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)).v; } catch { return null; } }, key)).toBe(1);
  expect(await page.evaluate((k) => localStorage.getItem(k), `${KEPT}b-owl-squares`)).toBe("{not a picture");
});

test("a built-in whose save turns unreadable is not started fresh under its name", async ({ page }) => {
  const [key, good] = savedArt("owl", "squares", 4);
  await seed(page, [[key, good]]);
  await page.goto("/");
  await expect(page.locator('[data-art="owl"] .badge')).toBeVisible();
  await page.evaluate((k) => localStorage.setItem(k, "{not a picture"), key);
  await page.locator('[data-art="owl"] .open').click();
  await page.locator("#pick-squares").click();
  await expect(page.locator("#notice")).toContainText("could not be opened");
  await expect(page.locator(".painter")).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe("{not a picture");
  await expect(page.locator(".gallery .note").first()).toContainText("One picture could not be read");
});

test("a picture that cannot be deleted stays, and the game says so", async ({ page }) => {
  await page.goto("/");
  await makeFromPhoto(page, { style: "squares" });
  await page.locator("#back").click();
  await page.evaluate(() => {
    Storage.prototype.removeItem = () => { throw new DOMException("blocked", "SecurityError"); };
  });
  await page.locator("#mine .del").click();
  await page.locator("#confirm-delete").click();
  await expect(page.locator("#notice")).toContainText("could not be deleted");
  await expect(page.locator("#mine .tile")).toHaveCount(1);
});

test("an unreadable save is kept, never written over, and the gallery still works", async ({ page }) => {
  const [goodKey, good] = savedArt("owl", "squares", 10);
  await seed(page, [[`${PREFIX}p-broken`, "{this is not a save"], [`${PREFIX}p-future`, good.replace('"v":1', '"v":9')], [goodKey, good]]);
  await page.goto("/");
  await expect(page.locator(".gallery .note")).toContainText("2 pictures could not be read");
  await expect(page.locator('[data-art="owl"] .badge')).toHaveText("1%");
  await openArt(page, "owl", "squares");
  expect((await state(page)).picture.filled).toBe(10);
  await paintSpots(page, 3);
  await page.locator("#back").click();
  expect(await page.evaluate((k) => localStorage.getItem(k), `${PREFIX}p-broken`)).toBe("{this is not a save");
  expect(await page.evaluate((k) => localStorage.getItem(k), `${PREFIX}p-future`)).toContain('"v":9');
});

test("a save under the wrong name is not trusted", async ({ page }) => {
  const [, good] = savedArt("cat", "shapes", 3);
  await seed(page, [[`${PREFIX}b-dog-shapes`, good]]);
  await page.goto("/");
  await expect(page.locator(".gallery .note")).toContainText("One picture could not be read");
  await expect(page.locator('[data-art="cat"] .badge')).toHaveCount(0);
});

test("a blocked store never stops painting, and the game says it is not saving", async ({ page }) => {
  await page.addInitScript(() => {
    const no = () => { throw new DOMException("blocked", "SecurityError"); };
    Storage.prototype.getItem = no;
    Storage.prototype.setItem = no;
    Storage.prototype.key = no;
    Object.defineProperty(Storage.prototype, "length", { get: no });
  });
  await page.goto("/");
  await expect(page.locator(".gallery .note")).toContainText("not saving");
  await openArt(page, "rainbow", "shapes");
  await paintSpots(page, 4);
  expect((await state(page)).picture.filled).toBe(4);
});

test("a full store keeps painting and says so plainly", async ({ page }) => {
  await page.addInitScript((prefix) => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(prefix)) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, key, value);
    };
  }, PREFIX);
  await page.goto("/");
  await makeFromPhoto(page, { style: "shapes" });
  await expect(page.locator(".stage .note")).toContainText("Not saving right now");
  await paintSpots(page, 3);
  expect((await state(page)).picture.filled).toBe(3);
  expect((await state(page)).saved).toBe(false);
});
