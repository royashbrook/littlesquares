import { test, expect } from "./fixtures.js";
import { makeFromPhoto, openArt, paintSpots, PREFIX, savedArt, seed, state } from "./helpers.js";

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
