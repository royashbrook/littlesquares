// our own pictures, drawn here as 24 by 24 pixel art. nothing in this file comes from anywhere else.
// a row is either written out in full, or as runs ("b3 r2" is bbbrr), and a symmetric picture gives
// only its left half, which is mirrored. each picture runs through the same engine as a photo.
import type { Grid, Raster } from "../engine/types.ts";

export interface Art {
  id: string;
  name: string;
  colors: Record<string, string>;
  rows: string[];
}

export const SIDE = 24;

const runs = (s: string) => s.split(" ").map((t) => t[0].repeat(Number(t.slice(1)))).join("");
const half = (s: string) => {
  const left = runs(s);
  return left + [...left].reverse().join("");
};

export const ARTS: Art[] = [
  {
    id: "cat",
    name: "Cat",
    colors: { b: "a8d8f0", k: "3b2f3a", o: "f39a3c", w: "fff3e0", p: "f7a1b5", g: "b5e35a", l: "4f9a4f" },
    rows: [
      "b12", "b12", "b2 k2 b8", "b2 k1 o1 k1 b7", "b2 k1 o1 p1 k1 b6", "b2 k1 o1 p2 k1 b5", "b2 k1 o4 k5",
      "b1 k1 o10", "b1 k1 o10", "k1 o11", "k1 o11", "k1 o3 k1 g2 o5", "k1 o3 k1 g2 o5", "k1 o11",
      "k1 o9 p2", "k1 w4 o6 p1", "k1 w6 o3 k1 o1", "b1 k1 w7 k2 w1", "b2 k1 w9", "b3 k2 w7", "b5 k7",
      "b12", "l12", "l12",
    ].map(half),
  },
  {
    id: "puppy",
    name: "Puppy",
    colors: { b: "fdf0b8", k: "3a2a24", n: "9a6236", t: "e2b682", w: "fff8ee", p: "f28aa0", r: "e04848", y: "ffc21f" },
    rows: [
      "b12", "b12", "b5 k7", "b3 k3 t6", "b2 k1 n2 k1 t6", "b1 k1 n3 k1 t6", "k1 n4 k1 t6", "k1 n4 k1 t6",
      "k1 n4 k1 t2 k2 t2", "k1 n4 k1 t2 k2 t2", "k1 n4 k1 t6", "k1 n4 k1 t6", "b1 k1 n3 k1 t4 w2",
      "b1 k1 n3 k1 t3 w3", "b2 k1 n1 k1 t4 w1 k2", "b3 k1 t4 w2 k2", "b3 k1 t4 w3 k1", "b4 k1 t4 w1 p2",
      "b5 k2 t2 w1 p2", "b7 k5", "b7 r5", "b7 r4 y1", "b11 y1", "b12",
    ].map(half),
  },
  {
    id: "fish",
    name: "Fish",
    colors: { b: "7cc7ea", u: "d8f3ff", o: "f5873a", w: "ffffff", k: "2b2b3a", y: "ffe066", g: "3f9a56", s: "f1d9a0" },
    rows: [
      "b24", "b17 u1 b6", "b24", "b19 u1 b4", "b24", "b8 o5 b11", "b6 o8 b10", "b4 o12 b4 o3 b1",
      "b3 o14 b2 o4 b1", "b2 o3 w2 o4 y2 o5 b1 o4 b1", "b1 o4 w1 k1 o4 y2 o6 o4 b1", "b1 o4 w2 o4 y2 o10 b1",
      "b1 o10 y2 o10 b1", "b1 o10 y2 o10 b1", "b2 o9 y2 o5 b1 o4 b1", "b3 o14 b2 o4 b1", "b4 o12 b4 o3 b1",
      "b6 o5 b13", "b24", "b2 g1 b21", "b2 g1 b8 g1 b12", "b1 g2 b8 g1 b12", "s24", "s24",
    ].map(runs),
  },
  {
    id: "flower",
    name: "Flower",
    colors: { b: "cfeefc", p: "ff8fc0", y: "ffd23f", g: "3f9a48", l: "9bd870" },
    rows: [
      "b12", "b12", "b8 p4", "b7 p5", "b4 p3 b1 p4", "b3 p9", "b3 p9", "b4 p5 y3", "b2 p6 y4", "b1 p7 y4",
      "b1 p7 y4", "b2 p6 y4", "b3 p6 y3", "b3 p9", "b4 p8", "b5 p3 b1 p3", "b8 p2 b1 g1", "b11 g1",
      "b6 g4 b1 g1", "b5 g7", "b7 g3 b1 g1", "b11 g1", "l12", "l12",
    ].map(half),
  },
  {
    id: "house",
    name: "House",
    colors: { b: "9fd8ff", r: "d9534f", w: "fbe7c6", n: "4f9fd8", d: "8a5a3c", g: "6cbf5a" },
    rows: [
      "b12", "b12", "b11 r1", "b10 r2", "b9 r3", "b8 r4", "b7 r5", "b6 r6", "b5 r7", "b4 r8", "b3 r9", "b2 r10",
      "b3 w9", "b3 w2 n3 w4", "b3 w2 n3 w4", "b3 w2 n3 w4", "b3 w9", "b3 w7 d2", "b3 w7 d2", "b3 w7 d2",
      "b3 w7 d2", "g12", "g12", "g12",
    ].map(half),
  },
  {
    id: "rocket",
    name: "Rocket",
    colors: { b: "26305e", s: "fff3b0", r: "e8474c", w: "f4f6fb", n: "7fd0f5", o: "ff8a3d", y: "ffd84a" },
    rows: [
      "b12", "b11 r1", "b3 s1 b6 r2", "b9 r3", "b9 w3", "b8 w4", "b2 s1 b5 w4", "b8 w2 n2", "b8 w2 n2", "b8 w4",
      "b8 w4", "b8 w4", "b8 w4", "b7 r1 w4", "b6 r2 w4", "b5 r3 w4", "b5 r3 w4", "b5 r2 b2 r3", "b9 o3",
      "b9 o1 y2", "b4 s1 b5 o1 y1", "b10 o1 y1", "b11 o1", "b12",
    ].map(half),
  },
  {
    id: "rainbow",
    name: "Rainbow",
    colors: { ".": "bfe6ff", r: "ef5350", o: "ffa040", y: "ffe04a", g: "66c25a", u: "4f8fe8", v: "9064d8", w: "ffffff" },
    rows: [
      "........................",
      "........................",
      "........................",
      "........................",
      "..........rrrr..........",
      ".......rrrrrrrrrr.......",
      ".....rrroooooooorrr.....",
      "....rroooyyyyyyooorr....",
      "...rrooyyyyggyyyyoorr...",
      "..rrooyyggggggggyyoorr..",
      "..rooyygguuuuuuggyyoor..",
      ".rroyygguuvvvvuuggyyorr.",
      ".rooygguuvvvvvvuuggyoor.",
      ".royyguuvv....vvuugyyor.",
      "rroyyguvv......vvugyyorr",
      "rwwwwwwvv......vvwwwwwwr",
      "wwwwwwwwv......vwwwwwwww",
      ".wwwwww..........wwwwww.",
      "..wwww............wwww..",
      "........................",
      "........................",
      "........................",
      "........................",
      "........................",
    ],
  },
  {
    id: "strawberry",
    name: "Strawberry",
    colors: { b: "e9f7e4", g: "3f9e4d", r: "e8383d", y: "ffe27a" },
    rows: [
      "b12", "b12", "b10 g2", "b10 g2", "b6 g6", "b4 g3 r2 g3", "b3 g2 r7", "b2 r10", "b1 r3 y1 r4 y1 r2", "b1 r11",
      "r2 y1 r5 y1 r3", "r12", "r4 y1 r4 y1 r2", "b1 r11", "b1 r2 y1 r4 y1 r3", "b2 r10", "b2 r3 y1 r3 y1 r2",
      "b3 r9", "b4 r3 y1 r4", "b5 r7", "b7 r5", "b9 r3", "b12", "b12",
    ].map(half),
  },
  {
    id: "turtle",
    name: "Turtle",
    colors: { b: "bfe9f2", d: "2f6b3a", g: "62b04c", l: "b8de7c", k: "1f2a1f", y: "e8c66a", s: "f6e6bd" },
    rows: [
      "b24", "b24", "b24", "b24", "b24", "b7 d8 b9", "b5 d1 g10 d1 b7", "b4 d1 g4 d1 g2 d1 g3 d1 b7",
      "b3 d1 g3 d3 g3 d3 g2 d1 b5", "b3 d1 g2 d1 g3 d1 g3 d1 g2 d1 b1 l4 b1", "b2 d1 g3 d1 g3 d1 g3 d1 g3 d1 l2 k1 l1 b1",
      "b2 d1 g3 d4 g3 d4 g1 d1 l4 b1", "b2 d17 l3 b2", "b2 y16 b6", "b3 l3 b8 l3 b7", "b3 l3 b8 l3 b7",
      "b24", "b24", "b24", "b24", "s24", "s24", "s24", "s24",
    ].map(runs),
  },
  {
    id: "sun",
    name: "Sun",
    colors: { ".": "8fd3ff", o: "ff9f2e", y: "ffd83d", k: "6b3d1e", p: "ff9aa8" },
    rows: [
      "..........oooo..........",
      "..........oooo..........",
      "..........oooo..........",
      "....oo.....oo.....oo....",
      "...oooo..........oooo...",
      "...oooo..yyyyyy..oooo...",
      "....oo..yyyyyyyy..oo....",
      ".......yyyyyyyyyy.......",
      "......yyyyyyyyyyyy......",
      ".....yyykkyyyykkyyy.....",
      "ooo..yyykkyyyykkyyy..ooo",
      "oooo.yyykkyyyykkyyy.oooo",
      "oooo.yypyyyyyyyypyy.oooo",
      "ooo..yppkyyyyyykppy..ooo",
      ".....yypykyyyykypyy.....",
      "......yyyykkkkyyyy......",
      ".......yyyyyyyyyy.......",
      "....oo..yyyyyyyy..oo....",
      "...oooo..yyyyyy..oooo...",
      "...oooo..........oooo...",
      "....oo.....oo.....oo....",
      "..........oooo..........",
      "..........oooo..........",
      "..........oooo..........",
    ],
  },
  {
    id: "butterfly",
    name: "Butterfly",
    colors: { b: "e6f4ff", k: "3a2d4a", v: "8e5bd6", p: "ff8fc8", y: "ffd84a", l: "8fd16a" },
    rows: [
      "b12", "b12", "b9 k1 b2", "b10 k1 b1", "b2 v4 b5 k1", "b1 v6 b4 k1", "v3 p3 v2 b3 k1", "v2 p2 y2 p1 v2 b2 k1",
      "v2 p2 y2 p2 v2 b1 k1", "v2 p6 v3 k1", "b1 v3 p4 v3 k1", "b2 v8 b1 k1", "b4 v6 b1 k1", "b3 v7 b1 k1",
      "b2 v2 p4 v2 b1 k1", "b2 v1 p2 y2 p1 v2 b1 k1", "b2 v2 p4 v2 b1 k1", "b3 v6 b2 k1", "b4 v4 b3 k1", "b11 k1",
      "b12", "b12", "l12", "l12",
    ].map(half),
  },
  {
    id: "owl",
    name: "Owl",
    colors: { b: "3b3570", s: "fff3b0", n: "9a6a44", w: "fff6e0", k: "2a1d14", o: "ffa53a", t: "e9cfa0", d: "5e3c22" },
    rows: [
      "b12", "b1 s1 b10", "b3 n1 b8", "b3 n2 b7", "b3 n9", "b2 n10", "b2 n1 w5 n4", "b2 w2 k2 w2 n4",
      "b2 w2 k2 w2 n2 o2", "b2 n1 w5 n2 o2", "b2 n9 o1", "b2 n3 t7", "b1 n3 t8", "b1 n3 t2 n1 t5", "b1 n3 t8",
      "b1 n3 t3 n1 t4", "b1 n4 t7", "b2 n4 t6", "b3 n9", "d6 o2 d1 o1 d2", "b12", "b12", "b12", "b12",
    ].map(half),
  },
];

export const ART_IDS: ReadonlySet<string> = new Set(ARTS.map((a) => a.id));
export const artById = (id: string) => ARTS.find((a) => a.id === id) ?? null;

/** the picture at its own size, one pixel per art pixel */
export function artRaster(art: Art): Raster {
  const h = art.rows.length, w = art.rows[0].length, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = art.colors[art.rows[y][x]];
      const n = parseInt(c, 16), o = (y * w + x) * 4;
      data[o] = (n >> 16) & 255; data[o + 1] = (n >> 8) & 255; data[o + 2] = n & 255; data[o + 3] = 255;
    }
  return { width: w, height: h, data };
}

/** built-ins keep their own pixel grid: one square per art pixel, or shapes from a six times bigger picture */
export const artGrid = (style: "squares" | "shapes"): Grid =>
  style === "squares" ? { across: SIDE, minArea: 1, minDepth: 0, smooth: 0 } : { across: SIDE * 6, minArea: 30, minDepth: 6, smooth: 1 };

export const artColors = (art: Art) => Object.keys(art.colors).length;
