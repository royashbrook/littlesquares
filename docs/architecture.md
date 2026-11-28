# architecture note

**stage:** prototype, 0.x. `paintpatch` / "Paint Patch" is a working name: nothing is public (repo,
domain, deploy) until the real name is picked. `wrangler.jsonc` has no route and the deploy
workflow refuses to run until a `PUBLIC_ORIGIN` repository variable exists.

**what it is:** color by number on our own drawn pictures, or on a puzzle made from the player's own
photo. safe by construction: there are no outside pictures (no feed, no downloads, no sharing, no
accounts), and the photo never leaves the device. it is decoded, shrunk, turned into a puzzle in the
page and dropped; only the numbered puzzle is saved.

**sharing:** none, on purpose. pictures are the player's own, and the house rule of share-a-seed does
not fit: the content is not seed-generated.

**shell profile:** puzzle / casual game. the gallery leads with one big primary action (make one from
a photo) above the picture tiles. painting is full screen with a compact back button. orientation
`any`, laid out for ipad portrait and landscape and a phone.

**stack:** svelte 5, strict typescript, vite, playwright on chromium and webkit against the built
artifact. plain svelte, no sveltekit.

**renderer:** one canvas. the puzzle is drawn once into a small offscreen canvas at its own size (one
pixel per puzzle pixel) and scaled up; outlines and numbers are drawn only for what is on screen,
and only once they are readable; a fill rewrites only that spot's pixels. nothing is one dom node per
cell, so a 200 by 200 grid (40,000 spots) pans and zooms like a small one.

## who owns what

| part | where | notes |
|---|---|---|
| engine | `src/engine/` | no dom, deterministic for a given raster. resample, quantize, spots, paint rules, save |
| our pictures | `src/content/pictures.ts` | twelve 24x24 pixel-art originals, authored here as strings |
| photo reading | `src/ui/photo.ts` | createImageBitmap with `imageOrientation: "from-image"`, shrunk to 1024 at once, cropped to a 400 square |
| painting surface | `src/ui/board.ts` | view, gestures, drawing |
| storage | `src/lib/library.ts` | one localStorage slot per picture; an unreadable slot is left alone |
| sound | `src/lib/sound.ts` | synthesized on demand, starts on a touch, nothing loaded |
| screens | `src/App.svelte`, `src/ui/` | gallery, make one, paint, done, sheets |
| shell paint | `src/app.css` | theme tokens at the top, with a second theme to prove the reskin |

## the engine

- **in:** an rgba raster. **out:** `{ w, h, palette, labels, regionOf, regions }`, where each region
  has its color, area, a label point and its depth.
- **resample** by exact area average, so the result depends only on the numbers in.
- **quantize:** median cut in lab, then six k-means passes in lab. no randomness anywhere. palette
  colors closer than delta e 5 are merged (a child cannot tell them apart), so a palette can come out
  a little under the asked-for count; never over.
- **detail** is one continuous control from 0 to 1, and picture size and detail are the same thing:
  - squares: 16 to 200 cells across (geometric), every cell a spot.
  - shapes: a working picture 90 to 320 pixels across; minimum spot area 48 down to 4 pixels; every
    spot holds a 3x3 block at the low end, a plus shape in the middle and may be one pixel wide at the
    very top; 2, 1 or 0 smoothing passes (3x3 majority).
  - shapes then folds every spot under the minimum into the neighbor it shares the most edge with,
    repeating until none is left. each pass removes at least one spot, so it always ends.
- **label point:** the deepest pixel of the spot by a chamfer 3-4 distance transform, the one nearest
  the middle of that ridge. it is always inside the spot.
- **max zoom follows the puzzle:** the narrowest spot reaches 64 css px across at full zoom (a squares
  cell is 64 px), so every spot is comfortably tappable at any detail. the view keeps the middle of
  the screen on the picture, so every corner can be brought to the middle.
- **built-ins** keep their own pixel grid: squares are the 24x24 art itself, shapes come from the art
  at six times the size, with the art's own colors.

## saves

one slot per picture, `paintpatch:pic:<id>`: the palette as hex, the labels as base64 runs, and one
bit per spot. spots are rebuilt from the labels on load (the same function that made them), so ids
line up. everything is checked on load, a bad save is refused whole, and an unreadable slot is never
written over (new pictures get new ids). writes report whether they stuck; a full or blocked store
shows a plain note and painting carries on. a built-in is only saved once something is painted.

## proof

`npm run verify` walks the content space: every built-in in both styles, and made-up photos on three
seeds across eleven detail steps and four color counts, both styles (288 puzzles). each must have every
number inside its spot, no shapes spot under the minimum area or depth, every color used, and save and
load back the same.

`bash scripts/gate.sh` runs the whole local gate against a fresh clone of the committed tree: npm ci,
type check, unit tests, the verifier, build, playwright on both engines, and the house checker against
the build served with the live headers. the log ends `GATE PASS` or `GATE FAIL`.

## not proven here

fun, reading level and whether an eight year old finds the controls obvious need a real playtest.
pinch and pan are tested with synthetic pointer events, and smoothness at the top of the detail range
is designed for (only what is on screen is drawn) but not measured on a real ipad. install, update
and the camera picker need a real device.
