// the painting surface itself, in node, with a stand-in canvas and a clock and frames this file moves by
// hand, so touches land at exact times however slow the machine is. tap.spec.js holds the same rules in
// real browsers
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { makeBuiltin } from "../src/content/builtin.ts";
import { artById } from "../src/content/pictures.ts";
import { makePuzzle } from "../src/engine/puzzle.ts";
import { photo } from "./raster.js";

// board.ts uses typescript that node does not strip by itself, so vite loads it, as in the build
const vite = await createServer({ root: new URL("..", import.meta.url).pathname, configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const { Board } = await vite.ssrLoadModule("/src/ui/board.ts");
await vite.close();

const real = performance.now;
let clock = 1000, frames = [];
performance.now = () => clock;
after(() => { performance.now = real; });
globalThis.window = { devicePixelRatio: 1 };
globalThis.requestAnimationFrame = (f) => frames.push(f);
globalThis.cancelAnimationFrame = () => {};
const pen = new Proxy({}, { get: (_, k) => (k === "createImageData" ? (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
const canvas = () => {
  const on = {};
  return { on, getContext: () => pen, addEventListener: (k, f) => (on[k] = f), setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
};
globalThis.document = { createElement: canvas };

const cat = makeBuiltin(artById("cat"), "squares");
// as many squares across as a famous picture, which node cannot decode
const famous = makePuzzle(photo(400, 400, 6), { style: "squares", colors: 10, detail: 0.35 });
const PHONE = [374, 626], IPAD = [804, 1030];

/** a board with nothing painted, and a finger on it. the picked color is the middle square's */
function open(p, [cw, ch], frame = 16) {
  frames = [];
  const middle = Math.floor(p.h / 2) * p.w + Math.floor(p.w / 2);
  const filled = new Uint8Array(p.regions.length), c = canvas();
  const b = new Board(c, p, filled, p.regions[middle].color, { filled() {}, wrong() {}, moved() {} });
  b.resize(cw, ch);
  const send = (type, at, id = 1) => c.on[type]({ pointerId: id, pointerType: "touch", button: 0, clientX: at.x, clientY: at.y, preventDefault() {} });
  let since = 0;
  /** time goes by, with a frame drawn every `frame` ms */
  const pass = (ms) => {
    for (let k = 0; k < ms; k++) {
      clock++;
      if (++since < frame) continue;
      since = 0;
      const due = frames;
      frames = [];
      for (const f of due) f();
    }
  };
  const tap = (at, held = 80) => { send("pointerdown", at); pass(held); send("pointerup", at); };
  return { b, middle, center: { x: cw / 2, y: ch / 2 }, send, pass, tap, painted: () => [...filled.keys()].filter((i) => filled[i]) };
}
/** the longest run of the picked color along one row */
function longestRun(p, color) {
  let best = [], run = [];
  for (const r of p.regions) {
    run = r.color !== color ? [] : r.id % p.w && run.length ? [...run, r.id] : [r.id];
    if (run.length > best.length) best = run;
  }
  return best;
}
const near = (a, b, by = 0.01) => Math.abs(a - b) <= by;

// a child taps on the square, and keeps tapping where it went, a finger down 80ms each time
for (const [what, p, size] of [["the cat on a phone", cat, PHONE], ["a famous picture's size on an ipad", famous, IPAD]])
  for (const every of [250, 300, 350, 400, 450])
    for (const frame of [16, 200])
      test(`${what}, a tap every ${every}ms, a frame every ${frame}ms: painted within three taps`, () => {
        const { b, middle, center, tap, pass, painted } = open(p, size, frame);
        assert.ok(b.scale < 20);
        for (let i = 0; i < 3; i++) {
          tap(i ? center : b.point(middle));
          pass(every - 80);
        }
        assert.deepEqual(painted(), [middle]);
      });

test("a tap during the zoom paints nothing and does not make the zoom take longer", () => {
  for (const at of [40, 120, 250]) {
    const { b, middle, center, tap, pass, painted } = open(cat, PHONE);
    tap(b.point(middle));
    pass(at);
    assert.ok(b.scale < 47.9, "still zooming");
    tap(center);
    // 380ms after the first finger lifted, and a frame to draw it
    pass(380 - at - 80 + 16);
    assert.ok(near(b.scale, 48), `${b.scale.toFixed(1)}px with a tap ${at}ms in`);
    assert.deepEqual(painted(), []);
    assert.ok(near(b.point(middle).x, center.x, 1) && near(b.point(middle).y, center.y, 1), "on the square first tapped");
  }
});

test("a finger held on past the end of the zoom lets it finish as it lifts", () => {
  const { b, middle, center, tap, pass, painted } = open(cat, PHONE);
  tap(b.point(middle));
  pass(100);
  tap(center, 600);
  pass(16);
  assert.ok(near(b.scale, 48), `${b.scale.toFixed(1)}px`);
  assert.deepEqual(painted(), []);
});

test("a touch the system cancels during the zoom lets it finish, and one before it does nothing", () => {
  for (const by of [{ x: 0, y: 0 }, { x: 20, y: 0 }]) {
    const { b, middle, center, send, tap, pass, painted } = open(cat, PHONE);
    const whole = b.scale, at = b.point(middle);
    send("pointerdown", at);
    pass(40);
    send("pointercancel", at);
    pass(500);
    assert.equal(b.scale, whole, "a cancelled tap does not zoom");
    tap(b.point(middle));
    pass(100);
    // still, and drifted a little on the picked color, before it is a drag
    send("pointerdown", center);
    pass(40);
    send("pointermove", { x: center.x + by.x, y: center.y + by.y });
    send("pointercancel", center);
    pass(380 - 140 + 16);
    assert.ok(near(b.scale, 48), `${b.scale.toFixed(1)}px after a drift of ${by.x}`);
    assert.deepEqual(painted(), [], "and nothing is painted");
  }
});

test("a drag that starts during the zoom stops it there, and paints or moves as ever", () => {
  for (const paints of [true, false]) {
    const { b, middle, send, tap, pass, painted } = open(cat, PHONE);
    tap(b.point(middle));
    pass(100);
    const run = longestRun(cat, b.selected).filter((id) => { const x = b.point(id).x; return x > 20 && x < PHONE[0] - 20; });
    const other = cat.regions.find((r) => { const q = b.point(r.id); return r.color !== b.selected && q.x > 20 && q.x < PHONE[0] - 60 && q.y > 100 && q.y < PHONE[1] - 60; });
    const from = b.point(paints ? run[0] : other.id), to = paints ? b.point(run.at(-1)) : { x: from.x + 10, y: from.y + 40 };
    const was = { scale: b.scale, oy: b.oy };
    send("pointerdown", from);
    pass(160);
    for (let k = 1; k <= 10; k++) {
      send("pointermove", { x: from.x + ((to.x - from.x) * k) / 10, y: from.y + ((to.y - from.y) * k) / 10 });
      pass(16);
    }
    send("pointerup", to);
    const moved = b.oy;
    pass(600);
    assert.equal(b.scale, was.scale, "the zoom does not start up again");
    assert.equal(b.oy, moved, "nor move the picture");
    if (paints) assert.deepEqual(painted(), run);
    else {
      assert.deepEqual(painted(), []);
      assert.ok(near(moved - was.oy, 40), "the picture moved with the finger");
    }
  }
});

test("a stroke lifted at once is a stroke, not a tap: it paints every square it crossed and does not zoom", () => {
  for (const [p, size] of [[cat, PHONE], [famous, IPAD]]) {
    const { b, send, pass, painted } = open(p, size);
    const whole = b.scale, run = longestRun(p, b.selected), from = b.point(run[0]), to = b.point(run.at(-1));
    assert.ok(to.x - from.x > 30);
    send("pointerdown", from);
    for (let k = 1; k <= 6; k++) send("pointermove", { x: from.x + ((to.x - from.x) * k) / 6, y: from.y });
    pass(60);
    send("pointerup", to);
    pass(500);
    assert.deepEqual(painted(), run);
    assert.equal(b.scale, whole);
  }
});

test("a tap zooms in when squares are under 20px, and paints from 20px up", () => {
  for (const [square, zooms] of [[16.6, true], [19.9, true], [20.1, false], [23.8, false], [32, false]]) {
    const side = (square * 24) / 0.96;
    const { b, middle, tap, pass, painted } = open(cat, [side, side]);
    assert.ok(near(b.scale, square));
    tap(b.point(middle));
    pass(500);
    assert.deepEqual(painted(), zooms ? [] : [middle], `${square}px`);
    assert.ok(near(b.scale, zooms ? 48 : square), `${square}px went to ${b.scale}`);
  }
});
