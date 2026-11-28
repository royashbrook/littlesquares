import { test, expect } from "./fixtures.js";
import { choose, openArt, paintSpots, PREFIX, pointOf, savedArt, seed, state, tapSpot, todo } from "./helpers.js";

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
