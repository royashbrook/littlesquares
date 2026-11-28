import test from "node:test";
import assert from "node:assert/strict";
import { decode, encode } from "../src/engine/base64.ts";
import { makeBuiltin } from "../src/content/builtin.ts";
import { ARTS, ART_IDS } from "../src/content/pictures.ts";
import { makePuzzle } from "../src/engine/puzzle.ts";
import { fromSave, packRuns, toSave, unpackRuns } from "../src/engine/save.ts";
import { photo } from "./raster.js";

const pic = photo();
const picture = (style = "shapes", detail = 0.5) => {
  const puzzle = makePuzzle(pic, { style, colors: 10, detail });
  const filled = new Uint8Array(puzzle.regions.length);
  for (let i = 0; i < filled.length; i += 3) filled[i] = 1;
  return { id: "p-abc123", kind: "photo", art: null, puzzle, filled, created: 1_700_000_000_000, updated: 1_700_000_100_000 };
};
const edited = (edit) => {
  const raw = JSON.parse(toSave(picture()));
  edit(raw);
  return fromSave(JSON.stringify(raw), ART_IDS);
};

test("base64 goes there and back, and refuses anything else", () => {
  for (let n = 0; n < 40; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
    assert.deepEqual(decode(encode(bytes)), bytes);
  }
  for (const bad of ["a", "ab=", "a b", "abc!", "AB"]) assert.equal(decode(bad), null, bad);
});

test("label runs go there and back", () => {
  const labels = Uint8Array.from({ length: 5000 }, (_, i) => Math.floor(i / 300) % 7);
  assert.deepEqual(unpackRuns(packRuns(labels), labels.length, 7), labels);
  assert.equal(unpackRuns(packRuns(labels), labels.length + 1, 7), null, "too short");
  assert.equal(unpackRuns(packRuns(labels), labels.length - 1, 7), null, "too long");
  assert.equal(unpackRuns(packRuns(labels), labels.length, 6), null, "a color past the palette");
});

test("a saved picture comes back the same, in both styles and from built-ins", () => {
  for (const style of ["squares", "shapes"]) {
    const a = picture(style);
    const b = fromSave(toSave(a), ART_IDS);
    assert.ok(b, style);
    assert.deepEqual(b.puzzle.palette, a.puzzle.palette);
    assert.deepEqual([...b.puzzle.labels], [...a.puzzle.labels]);
    assert.deepEqual(b.puzzle.regions, a.puzzle.regions);
    assert.deepEqual([...b.filled], [...a.filled]);
    assert.equal(b.created, a.created);
  }
  for (const art of ARTS.slice(0, 3)) {
    const puzzle = makeBuiltin(art, "squares");
    const a = { id: `b-${art.id}-squares`, kind: "builtin", art: art.id, puzzle, filled: new Uint8Array(puzzle.regions.length), created: 1, updated: 2 };
    assert.deepEqual(fromSave(toSave(a), ART_IDS).puzzle.regions, puzzle.regions);
  }
});

test("a top-detail picture still saves small enough to keep many", () => {
  for (const style of ["squares", "shapes"]) {
    const raw = toSave(picture(style, 1));
    assert.ok(raw.length < 200_000, `${style} is ${raw.length} characters`);
    assert.ok(fromSave(raw));
  }
});

test("a save never holds the photo", () => {
  const raw = toSave(picture());
  assert.doesNotMatch(raw, /data:|blob:|image\//);
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ["art", "created", "filled", "h", "id", "kind", "labels", "n", "palette", "style", "updated", "v", "w"]);
});

test("anything that is not a save is refused without a crash", () => {
  for (const raw of [null, undefined, 42, "", "nope", "{}", "[]", "null", "42", '{"v":1}', "{".repeat(10), "x".repeat(700_000)]) assert.equal(fromSave(raw), null, String(raw).slice(0, 20));
});

test("a save with broken parts is refused", () => {
  const cases = {
    "a future version": (r) => (r.v = 2),
    "a bad id": (r) => (r.id = "../../etc"),
    "an unknown kind": (r) => (r.kind = "sticker"),
    "a photo that says it is a built-in": (r) => (r.art = "cat"),
    "a built-in we do not have": (r) => Object.assign(r, { kind: "builtin", art: "dragon" }),
    "an unknown style": (r) => (r.style = "dots"),
    "no width": (r) => delete r.w,
    "a fractional width": (r) => (r.w = 10.5),
    "a huge picture": (r) => Object.assign(r, { w: 4000, h: 4000 }),
    "a width that does not match the labels": (r) => (r.w -= 1),
    "an odd palette": (r) => (r.palette = r.palette.slice(0, -1)),
    "a palette that is not hex": (r) => (r.palette = "zzzzzz" + r.palette.slice(6)),
    "too many colors": (r) => (r.palette = "ffffff".repeat(17)),
    "a color nobody uses": (r) => (r.palette += "123456"),
    "labels that are not base64": (r) => (r.labels = "!!!!"),
    "labels cut short": (r) => (r.labels = r.labels.slice(0, -8)),
    "the wrong spot count": (r) => (r.n += 1),
    "a filled list too long": (r) => (r.filled += "AAAA"),
    "a filled bit past the end": (r) => (r.filled = r.filled.slice(0, -1) + "_"),
    "a filled list that is a number": (r) => (r.filled = 7),
    "a date that is not a number": (r) => (r.created = "yesterday"),
    "a negative date": (r) => (r.updated = -5),
  };
  for (const [name, edit] of Object.entries(cases)) assert.equal(edited(edit), null, name);
});
