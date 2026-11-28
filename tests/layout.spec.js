import { test, expect } from "./fixtures.js";
import { SIZES, makeFromPhoto, offScreen, openArt, overflow, paintSpots, savedArt, seed, settled, smallTargets, state } from "./helpers.js";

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
