import { expect } from "./fixtures.js";
import { builtinId, makeBuiltin } from "../src/content/builtin.ts";
import { artById } from "../src/content/pictures.ts";
import { toSave } from "../src/engine/save.ts";
import { photo, png } from "./raster.js";

export const PREFIX = "littlesquares:pic:";
export const SETTINGS = "littlesquares:settings";
export const SIZES = {
  "ipad portrait": { width: 820, height: 1180 },
  "ipad landscape": { width: 1180, height: 820 },
  "phone portrait": { width: 390, height: 844 },
};

/** what the page is really holding */
export const state = (page) => page.evaluate(() => window.__littlesquares.state());
/** every spot still to paint on the open picture */
export const todo = (page) => page.evaluate(() => window.__littlesquares.todo());
export const pointOf = (page, id) => page.evaluate((i) => window.__littlesquares.point(i), id);

/** a built-in picture, saved before the page's own scripts run, with some or all of it painted */
export function savedArt(art, style, paint = "all") {
  const puzzle = makeBuiltin(artById(art), style);
  const filled = new Uint8Array(puzzle.regions.length);
  if (paint === "all") filled.fill(1);
  else for (let i = 0; i < paint; i++) filled[i] = 1;
  return [PREFIX + builtinId(art, style), toSave({ id: builtinId(art, style), kind: "builtin", art, puzzle, filled, created: 1, updated: 2 })];
}
export async function seed(page, entries = [], { sound = false } = {}) {
  await page.addInitScript(([list, settings, quietSound]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    if (quietSound) localStorage.setItem(settings, JSON.stringify({ sound: false }));
    for (const [k, v] of list) localStorage.setItem(k, v);
  }, [entries, SETTINGS, !sound]);
}

export async function openArt(page, art, style) {
  await page.locator(`[data-art="${art}"] .open`).click();
  await page.locator(`#pick-${style}`).click();
  await expect(page.locator(".painter")).toBeVisible();
}

export const choose = (page, color) => page.locator(`.swatch[data-color="${color}"]`).click();

/** a real tap where the spot's number is */
export async function tapSpot(page, id) {
  const pt = await pointOf(page, id);
  await page.mouse.click(pt.x, pt.y);
}

/** paints spots through the screen, color by color, up to a limit */
export async function paintSpots(page, limit = Infinity) {
  let done = 0;
  const byColor = new Map();
  for (const s of await todo(page)) byColor.set(s.color, [...(byColor.get(s.color) ?? []), s]);
  for (const [color, spots] of byColor) {
    if (done >= limit) break;
    if (!(await page.locator(".painter").isVisible())) break;
    await choose(page, color);
    for (const s of spots) {
      if (done >= limit || !(await page.locator(".painter").isVisible())) break;
      await tapSpot(page, s.id);
      done++;
    }
  }
  return done;
}

/** a made-up photo through the real file input, made into a puzzle */
export async function makeFromPhoto(page, { style = "shapes", detail = null, more = 0, seed: s = 3, width = 480, height = 360 } = {}) {
  await page.locator("#make").click();
  await page.locator("#photo").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png(photo(width, height, s)) });
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator(`#style-${style}`).click();
  if (detail !== null) await page.locator("#detail").fill(String(detail));
  for (let i = 0; i < more; i++) await page.locator("#more").click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#spots")).toContainText("spots");
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
}

/** the big wave, a famous picture, through the maker, in a style */
export async function makeWave(page, style) {
  await page.locator('[data-pack="great-wave"] .open').click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await page.locator(`#style-${style}`).click();
  await expect(page.locator("#make-it")).toBeEnabled();
  await expect(page.locator("#spots")).toContainText("spots");
  await page.locator("#make-it").click();
  await expect(page.locator(".painter")).toBeVisible();
}

/** two fingers on the picture: they start from and end at the given points. by default both land
 * at once. `late` lands the second finger that many ms after the first, and `drift` moves the first
 * finger that far meanwhile, the way a real hand starts a pinch on an ipad. the page's clock is
 * stood in for while the events are sent, all in one go with nothing else running, and set for each
 * event, so 60ms is exactly 60ms however slow the machine running the test is. the real clock is
 * back before anything else runs */
export const fingers = (page, a0, b0, a1, b1, { steps = 12, late = 0, drift = null } = {}) =>
  page.evaluate(([a0, b0, a1, b1, steps, late, drift]) => {
    const c = document.querySelector(".stage canvas");
    const start = performance.now();
    let t = start;
    Object.defineProperty(performance, "now", { value: () => t, configurable: true, writable: true });
    const ev = (type, id, p) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: id === 31, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    const at = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    try {
      ev("pointerdown", 31, a0);
      let a = a0;
      if (late) {
        const target = drift ? { x: a0.x + drift.x, y: a0.y + drift.y } : a0;
        for (let k = 1; k <= 4; k++) {
          t = start + (late * k) / 4;
          a = at(a0, target, k / 4);
          ev("pointermove", 31, a);
        }
      }
      ev("pointerdown", 32, b0);
      for (let k = 1; k <= steps; k++) {
        t += 8;
        ev("pointermove", 31, at(a, a1, k / steps));
        ev("pointermove", 32, at(b0, b1, k / steps));
      }
      ev("pointerup", 31, a1);
      ev("pointerup", 32, b1);
    } finally {
      delete performance.now;
    }
  }, [a0, b0, a1, b1, steps, late, drift]);

/** one finger down at a point, moved `drift` after `ms` of the page's clock, then lifted. the clock
 * is stood in for the same way as in fingers */
export const fingerHeld = (page, from, drift, ms) =>
  page.evaluate(([from, drift, ms]) => {
    const c = document.querySelector(".stage canvas");
    const start = performance.now();
    let t = start;
    Object.defineProperty(performance, "now", { value: () => t, configurable: true, writable: true });
    const ev = (type, p) => c.dispatchEvent(new PointerEvent(type, { pointerId: 61, pointerType: "touch", isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    try {
      ev("pointerdown", from);
      let p = from;
      for (let k = 1; k <= 4; k++) {
        t = start + (ms * k) / 4;
        p = { x: from.x + (drift.x * k) / 4, y: from.y + (drift.y * k) / 4 };
        ev("pointermove", p);
      }
      // still down: how much it has painted before the lift says whether it became a drag yet
      const before = window.__littlesquares.state().picture.filled;
      ev("pointerup", p);
      return before;
    } finally {
      delete performance.now;
    }
  }, [from, drift, ms]);

/** one finger dragged from one point to another over `ms` milliseconds */
export const touchDrag = (page, from, to, ms, steps = 12) =>
  page.evaluate(async ([from, to, ms, steps]) => {
    const c = document.querySelector(".stage canvas");
    const ev = (type, p) => c.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: "touch", isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    ev("pointerdown", from);
    let p = from;
    for (let k = 1; k <= steps; k++) {
      if (ms) await new Promise((r) => setTimeout(r, ms / steps));
      p = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps };
      ev("pointermove", p);
    }
    ev("pointerup", p);
  }, [from, to, ms, steps]);

/** spreads two fingers apart around a point */
export const pinchOut = (page, c, from = 20, to = 160) =>
  fingers(page, { x: c.x - from, y: c.y }, { x: c.x + from, y: c.y }, { x: c.x - to, y: c.y }, { x: c.x + to, y: c.y });

/** two fingers sliding together, which moves the picture without zooming */
export const slide = (page, from, by) =>
  fingers(page, { x: from.x - 30, y: from.y }, { x: from.x + 30, y: from.y }, { x: from.x - 30 + by.x, y: from.y + by.y }, { x: from.x + 30 + by.x, y: from.y + by.y });

/** waits out entrance animations, so a control is measured at its real size */
export const settled = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    await Promise.all(document.getAnimations()
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {})));
  });

/** every visible control clears 44px on its short side */
export const smallTargets = (page) =>
  page.evaluate(() => {
    const open = [...document.querySelectorAll("dialog[open]")].pop();
    return [...(open ?? document).querySelectorAll("button, a[href], [role=button], label.filebtn")]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && Math.min(r.width, r.height) < 44)
      .map(({ el, r }) => `${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });

/** the page itself never scrolls */
export const overflow = (page) =>
  page.evaluate(() => {
    const d = document.documentElement;
    return d.scrollWidth > innerWidth + 1 || d.scrollHeight > innerHeight + 1;
  });
export const offScreen = (page, selector) =>
  page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1);
  }).length, selector);
