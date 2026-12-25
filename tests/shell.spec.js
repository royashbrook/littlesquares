import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { test, expect } from "./fixtures.js";
import { makeFromPhoto, openArt, paintSpots, state, todo, tapSpot, choose } from "./helpers.js";

const ETHOS = "no ads, no lives, no timers, nothing to buy, no accounts, no cookies, nothing sold or shared.";
const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

test("the page and the about sheet carry the house ethos, word for word", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("meta[name=description]")).toHaveAttribute("content", new RegExp(ETHOS.replaceAll(".", "\\.")));
  const manifest = await (await page.request.get("/manifest.json")).json();
  expect(manifest.description).toContain(ETHOS);
  await page.locator("#about").click();
  await expect(page.locator(".sheet-title")).toHaveText("Little Squares");
  await expect(page.locator(".ethos")).toHaveText(ETHOS);
  await expect(page.locator(".maker-mark")).toContainText("made with love by");
  await expect(page.locator(".maker-mark a")).toHaveCount(3);
});

test("the build is on screen and matches what was served", async ({ page }) => {
  await page.goto("/");
  const served = await (await page.request.get("/version.json")).json();
  await expect(page.locator("#version")).toHaveText(`v${served.version}`);
  await expect(page.locator("meta[name=build]")).toHaveAttribute("content", served.build);
  await page.locator("#about").click();
  await expect(page.locator(".version")).toContainText(served.build);
});

test("how to play opens in the app", async ({ page }) => {
  await page.goto("/");
  await page.locator("#howto").click();
  await expect(page.getByRole("heading", { name: "How to play" })).toBeVisible();
  await expect(page.locator(".howto")).toContainText("Find one");
  await expect(page.locator(".howto li", { hasText: "Tap a spot" })).toContainText("Tap tiny squares to zoom in.");
  await page.locator("#close").click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("escape closes a sheet", async ({ page }) => {
  await page.goto("/");
  await page.locator("#about").click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("the game runs on the live content security policy with nothing refused", async ({ page }) => {
  const refused = [];
  page.on("console", (m) => { if (/content security policy|refused to/i.test(m.text())) refused.push(m.text()); });
  page.on("pageerror", (e) => refused.push(String(e)));
  await page.goto("/");
  await openArt(page, "fish", "shapes");
  await paintSpots(page, 4);
  await page.locator("#find").click();
  await page.locator("#back").click();
  await makeFromPhoto(page, { style: "squares" });
  await paintSpots(page, 3);
  expect(refused).toEqual([]);
});

test("sound remembers its setting, and the test run makes no noise", async ({ page }) => {
  await page.goto("/");
  await page.locator("#about").click();
  await expect(page.locator("#sound")).toHaveAttribute("aria-checked", "true");
  await page.locator("#sound").click();
  await expect(page.locator("#sound")).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await page.locator("#about").click();
  await expect(page.locator("#sound")).toHaveText("Sound: off");
  expect(await page.evaluate(() => window.__quiet?.loud ?? 0)).toBe(0);
});

test("the game makes its sound through the silent output", async ({ page }) => {
  await page.goto("/");
  await openArt(page, "sun", "shapes");
  await paintSpots(page, 5);
  await page.waitForTimeout(300);
  const q = await page.evaluate(() => window.__quiet);
  expect(q.through).toBeGreaterThan(0);
  expect(q.loud).toBe(0);
});

// the host adds its cookieless page-speed beacon on the live site. the house standard allows that one
// service, so its two hosts are the only ones a request may go to besides this origin
const BEACON = new Set(["static.cloudflareinsights.com", "cloudflareinsights.com"]);

test("no cookies, and every request stays on this origin or the allowed beacon", async ({ page, context }) => {
  const away = [];
  page.on("request", (r) => {
    if (r.url().startsWith("data:") || BEACON.has(new URL(r.url()).hostname)) return;
    if (!r.url().startsWith(new URL(page.url() === "about:blank" ? r.url() : page.url()).origin)) away.push(r.url());
  });
  await page.goto("/");
  await openArt(page, "owl", "squares");
  await paintSpots(page, 3);
  await page.locator("#back").click();
  // making from a photo sends nothing anywhere either
  await makeFromPhoto(page, { style: "shapes" });
  await paintSpots(page, 2);
  expect(away).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test.describe("offline and updates", () => {
  // the server is really switched off, on a private port. webkit's emulated offline mode fails the
  // reload inside the automation before the service worker is asked, which would prove nothing
  test("after one visit the game starts and paints with the server gone", async ({ page }) => {
    const port = await freePort();
    const server = spawn(process.execPath, ["scripts/serve.mjs"], { env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
    const gone = new Promise((resolve) => server.once("exit", resolve));
    const url = `http://127.0.0.1:${port}/`;
    try {
      await expect.poll(() => fetch(url).then((r) => r.ok, () => false), { timeout: 10000 }).toBe(true);
      await page.goto(url);
      await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 20000 });
      server.kill();
      await gone;
      await expect.poll(() => fetch(url).then(() => "up", () => "down")).toBe("down");
      await page.reload();
      await openArt(page, "house", "shapes");
      const [first] = await todo(page);
      await choose(page, first.color);
      await tapSpot(page, first.id);
      await expect.poll(async () => (await state(page)).picture.filled).toBe(1);
    } finally {
      server.kill();
    }
  });

  test("check for update says so when this is the newest", async ({ page }) => {
    await page.goto("/");
    await page.locator("#about").click();
    await page.getByRole("button", { name: "Check for update" }).click();
    await expect(page.locator(".card [role=status]")).toHaveText("You have the newest version.");
    await expect(page.locator(".update")).toHaveCount(0);
  });
});

test.describe("with no service worker in the way of the probe", () => {
  test.use({ serviceWorkers: "block" });
  test("a newer build waits for a tap before it loads", async ({ page }) => {
    await page.route((url) => url.searchParams.has("update-probe"), (route) =>
      route.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="build" content="a-newer-build">' }),
    );
    await page.goto("/");
    await page.locator("#about").click();
    await page.getByRole("button", { name: "Check for update" }).click();
    await expect(page.locator(".card [role=status]")).toHaveText("A new version is ready.");
    await page.locator("#close").click();
    await expect(page.locator(".update")).toHaveText("New version, tap to load");
    const build = await page.locator("meta[name=build]").getAttribute("content");
    await page.waitForTimeout(400);
    await expect(page.locator("meta[name=build]")).toHaveAttribute("content", build);
  });
});
