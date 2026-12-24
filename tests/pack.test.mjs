import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { LICENSES, NASA_TERMS, PACK, PACK_IDS, creditsText, packSaveId } from "../src/content/pack.ts";
import { ART_IDS } from "../src/content/pictures.ts";
import { createLibrary, entryOf } from "../src/lib/library.ts";
import { paintedArea, percentOf } from "../src/engine/paint.ts";
import { makePuzzle } from "../src/engine/puzzle.ts";
import { ID, checkSave, fromSave, toSave } from "../src/engine/save.ts";
import { photo } from "./raster.js";

const DIR = new URL("../src/content/pack/", import.meta.url);
const files = readdirSync(DIR).filter((f) => !f.startsWith("."));
// the collections a picture may come from: each states its terms on the picture's own page
const HOSTS = new Set(["commons.wikimedia.org", "www.metmuseum.org", "www.artic.edu", "www.nga.gov", "www.rijksmuseum.nl", "images.nasa.gov", "www.nasa.gov", "science.nasa.gov", "photojournal.jpl.nasa.gov", "images-assets.nasa.gov"]);

test("the pack has a couple dozen pictures, each with a unique, saveable name", () => {
  assert.ok(PACK.length >= 20 && PACK.length <= 30, `${PACK.length} pictures`);
  assert.equal(PACK_IDS.size, PACK.length, "names are unique");
  for (const p of PACK) {
    assert.match(p.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, p.id);
    assert.match(packSaveId(p.id), ID, p.id);
    assert.ok(!ART_IDS.has(p.id), `${p.id} is also one of our pictures`);
  }
});

test("every bundled file has a credits entry, and every credits entry has its files", () => {
  const expected = PACK.flatMap((p) => [`${p.id}.webp`, `${p.id}-thumb.webp`]).sort();
  assert.deepEqual([...files].sort(), expected);
});

test("every picture is credited in full, under an allowed license, from a page that states it", () => {
  assert.deepEqual([...LICENSES], ["CC0 1.0", "Public domain"]);
  for (const p of PACK) {
    for (const field of ["name", "title", "creator", "date", "from", "source", "license"]) assert.ok(typeof p[field] === "string" && p[field].trim(), `${p.id} ${field}`);
    assert.ok(LICENSES.includes(p.license), `${p.id}: ${p.license}`);
    const url = new URL(p.source);
    assert.equal(url.protocol, "https:", p.id);
    assert.ok(HOSTS.has(url.hostname), `${p.id}: ${url.hostname}`);
    assert.ok(p.name.length <= 22, `${p.id}: "${p.name}" is long for a tile`);
    // nasa's picture pages do not state terms; its media guidelines do, and every nasa picture names them
    if (p.from === "NASA") assert.equal(p.terms, NASA_TERMS, p.id);
    else assert.equal(p.terms, undefined, `${p.id}: its source page states its terms`);
  }
  assert.equal(new URL(NASA_TERMS).hostname, "www.nasa.gov");
});

test("CREDITS.md is the list, word for word", () => {
  assert.equal(readFileSync(new URL("../CREDITS.md", import.meta.url), "utf8"), creditsText());
});

test("the files are small webp pictures, and the whole pack stays modest", () => {
  let total = 0;
  for (const f of files) {
    const bytes = readFileSync(new URL(f, DIR));
    assert.equal(bytes.subarray(0, 4).toString("latin1"), "RIFF", f);
    assert.equal(bytes.subarray(8, 12).toString("latin1"), "WEBP", f);
    total += statSync(new URL(f, DIR)).size;
    assert.ok(bytes.length < (f.endsWith("-thumb.webp") ? 16_000 : 160_000), `${f} is ${bytes.length} bytes`);
  }
  assert.ok(total < 2_200_000, `the pack is ${total} bytes`);
});

test("a pack picture saves and loads back, and only under a name the pack knows", () => {
  const puzzle = makePuzzle(photo(400, 400, 4), { style: "shapes", colors: 10, detail: 0.35 });
  const filled = new Uint8Array(puzzle.regions.length);
  for (let i = 0; i < filled.length; i += 2) filled[i] = 1;
  const art = PACK[0].id;
  const pic = { id: packSaveId(art), kind: "pack", art, puzzle, filled, created: 5, updated: 6 };
  const back = fromSave(toSave(pic), ART_IDS, PACK_IDS);
  assert.ok(back);
  assert.equal(back.kind, "pack");
  assert.equal(back.art, art);
  assert.deepEqual([...back.filled], [...filled]);
  assert.equal(checkSave(toSave({ ...pic, art: "not-in-the-pack" }), ART_IDS, PACK_IDS), null, "an unknown pack picture");
  assert.equal(checkSave(toSave({ ...pic, art: null }), ART_IDS, PACK_IDS), null, "a pack save with no picture");
  // a pack name is not one of our pictures, and the other way round
  assert.equal(checkSave(toSave({ ...pic, kind: "builtin" }), ART_IDS, PACK_IDS), null);
  assert.equal(checkSave(toSave({ ...pic, kind: "pack", art: "cat" }), ART_IDS, PACK_IDS), null);
});

test("saves made before the pack load exactly as they did, and write back byte for byte", () => {
  const old = JSON.parse(readFileSync(new URL("./old-saves.json", import.meta.url), "utf8"));
  assert.equal(old.length, 4);
  for (const raw of old) {
    const pic = fromSave(raw, ART_IDS, PACK_IDS);
    assert.ok(pic, raw.slice(0, 60));
    assert.equal(toSave(pic), raw);
    // and the old two-argument call still reads them too
    assert.ok(fromSave(raw, ART_IDS));
  }
});

test("saves made before progress counted area show the share of the picture that is painted", () => {
  const old = JSON.parse(readFileSync(new URL("./old-saves.json", import.meta.url), "utf8"));
  const slots = new Map(old.map((raw) => [`littlesquares:pic:${JSON.parse(raw).id}`, raw]));
  globalThis.localStorage = {
    get length() { return slots.size; },
    key: (i) => [...slots.keys()][i] ?? null,
    getItem: (k) => slots.get(k) ?? null,
    setItem: (k, v) => slots.set(k, String(v)),
    removeItem: (k) => slots.delete(k),
  };
  try {
    const lib = createLibrary();
    const shelf = lib.load();
    assert.equal(shelf.entries.length, old.length);
    for (const e of shelf.entries) {
      const pic = lib.open(e.id);
      const want = percentOf(paintedArea(pic.puzzle, pic.filled), pic.puzzle.w * pic.puzzle.h);
      assert.ok(Number.isInteger(e.percent) && e.percent >= 0 && e.percent <= 100, `${e.id}: ${e.percent}`);
      // the gallery's quick read and the opened picture agree
      assert.equal(e.percent, want, e.id);
      assert.equal(entryOf(pic).percent, want, e.id);
      assert.equal(e.percent === 100, e.done, e.id);
    }
  } finally {
    delete globalThis.localStorage;
  }
});
