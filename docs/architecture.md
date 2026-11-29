# architecture note

**stage:** prototype, 0.x. **Little Squares**, to live at https://littlesquares.royashbrook.com
(`wrangler.jsonc` declares the custom domain; the deploy workflow follows the checks on main, the
same shape as the other house games).

**what it is:** color by number on our own drawn pictures, or on a puzzle made from the player's own
photo. safe by construction: there are no outside pictures (no feed, no downloads, no sharing, no
accounts), and the photo never leaves the device. it is decoded, shrunk, turned into a puzzle in the
page and dropped; only the numbered puzzle is saved. at the top of the detail range that puzzle is a
200 by 200, 16 color copy of the cropped photo, kept on the device.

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
cell. while the view moves over more than 25,000 puzzle pixels, outlines and numbers wait and come
back 140ms after it stops, so a pinch over a top-detail picture does not stroke tens of thousands of
line pieces a frame.

## who owns what

| part | where | notes |
|---|---|---|
| engine | `src/engine/` | no dom, deterministic for a given raster. resample, quantize, spots, paint rules, save, thumbnails |
| our pictures | `src/content/pictures.ts` | twelve 24x24 pixel-art originals, authored here as strings |
| photo reading | `src/ui/photo.ts` | createImageBitmap with `imageOrientation: "from-image"`, shrunk to 1024 at once, cropped to a 400 square |
| preview | `src/ui/preview.worker.ts` | the engine in a module worker (same origin, `worker-src 'self'`), so sliders never freeze the page; falls back to the page if a worker cannot start, or has not answered a job within 5 seconds |
| painting surface | `src/ui/board.ts` | view, gestures, drawing. paints only through the engine's `tryFill` |
| storage | `src/lib/library.ts` | one localStorage slot per picture; the gallery keeps entries, not puzzles |
| sound | `src/lib/sound.ts` | synthesized on demand, starts on a touch, nothing loaded |
| screens | `src/App.svelte`, `src/ui/` | gallery, make one, paint, done, sheets |
| shell paint | `src/app.css` | theme tokens at the top, with a second theme to prove the reskin |

## the engine

- **in:** an rgba raster. **out:** `{ w, h, palette, labels, regionOf, regions }`, where each region
  has its color, area, a label point, its depth and `inner`, the side of the biggest square inside it.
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
- **max zoom follows the puzzle** (`maxScaleFor`): the narrowest spot, measured as the biggest square
  that fits in it, reaches 64 css px across at full zoom. a squares cell is 64 px. the view keeps the
  middle of the screen on the picture, so every corner can be brought to the middle.
- **built-ins** keep their own pixel grid: squares are the 24x24 art itself, shapes come from the art
  at six times the size, with the art's own colors.

## touch

a tap paints the spot under it. a drag that starts on a spot of the chosen color paints along its
path; a drag from anywhere else moves the picture; two fingers zoom and move. on an ipad the second
finger of a pinch lands up to ~60ms after the first, so a touch drag starts painting only after it
has moved past 8px and lasted 150ms; a second finger before that makes a pinch that paints nothing,
and a stroke lifted before then paints the path it took. the hold is timed with `performance.now()`;
the pinch tests stand in for that clock only while they send their events, so they land fingers at
exact times on any machine, and the game itself carries no clock anything else could swap.

## saves

one slot per picture, `littlesquares:pic:<id>`: the palette as hex, the labels as base64 runs, and one
bit per spot. everything is checked on load and a bad save is refused whole. at launch the gallery
reads each save through that full check but keeps only an entry (a few numbers and a 96 px
thumbnail); the spots are built from the labels only when a picture is opened, so launch costs a few
kilobytes per picture however many there are.

a slot that cannot be read is never written over. before any save, whatever is in the slot that this
tab did not write itself (a save from an older version, another tab, a broken write) is read, and if
it is not a readable picture it is copied to `littlesquares:kept:<id>` first; if the copy cannot be
made, the new painting is not saved and the screen says so. a built-in that was there at launch but
cannot be read when opened is not started fresh under its name. writes report whether they stuck; a
full or blocked store shows a plain note and painting carries on. a built-in is only saved once
something is painted. a delete always asks the store to let the picture go (an older save may be
there even when the latest one failed), and one that does not stick leaves the picture, with any
painting that could not be saved, and says so.

## proof

`npm run verify` walks the content space: every built-in in both styles, and made-up photos on three
seeds across eleven detail steps and four color counts, both styles (288 puzzles). each must have every
number inside its spot, no shapes spot under the minimum area or depth, every color used, full zoom
making the narrowest spot (measured independently in `tests/narrow.js`) at least 44 css px, and
labels and painted bits that save and load back exactly.

`bash scripts/gate.sh` runs the whole local gate against a fresh clone of the committed tree: npm ci,
type check, unit tests, the verifier, build, playwright on both engines, and the house checker against
the build served with the live headers. the log ends `GATE PASS` or `GATE FAIL`.

## not proven here

fun, reading level and whether an eight year old finds the controls obvious need a real playtest.
pinch timing is tested with synthetic pointer events shaped like an ipad's, and frame rate at the top
of the detail range is designed for but not measured on a real ipad. the launch memory test reads the
heap in chromium only. install, update and the camera picker need a real device.
