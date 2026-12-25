# architecture note

**stage:** prototype, 0.x. **Little Squares**, to live at https://littlesquares.royashbrook.com
(`wrangler.jsonc` declares the custom domain; the deploy workflow follows the checks on main, the
same shape as the other house games).

**what it is:** color by number on our own drawn pictures, on famous pictures that come with the game,
or on a puzzle made from the player's own photo. safe by construction: nothing is fetched from outside
(no feed, no downloads, no sharing, no accounts), the famous pictures are a fixed set picked by hand
and bundled with the build, and the photo never leaves the device. it is decoded, shrunk, turned into a puzzle in the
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
| famous pictures | `src/content/pack.ts`, `src/content/pack/` | the pack: public domain and cc0 paintings, prints and photos, one credits entry per picture, see below |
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
  that fits in it, reaches 64 css px across at full zoom. a squares cell is 64 px. a picture bigger
  than the board moves only until its edge is 24 css px in from the board's edge, so it can't be lost
  and every corner can still be brought on screen.
- **built-ins** keep their own pixel grid: squares are the 24x24 art itself, shapes come from the art
  at six times the size, with the art's own colors.

## famous pictures

a fixed pack of paintings, prints and photos, each one public domain or cc0 on the page it came from,
and each one picked to be plainly fine for a young child (no nudity, violence, war, religious scenes,
scary pictures, hunting or dead animals, and no people who could be recognized). `src/content/pack.ts`
holds one credits entry per picture: a short name for the tile, the title, who made it, the date, the
collection, the source page and the license, which must be `CC0 1.0` or `Public domain`.
[`CREDITS.md`](../CREDITS.md) is written from that list (`npm run credits`), is served as
`/credits.md`, and the about sheet has a picture credits page. the source pages are named there as text,
not links, so nothing in the game leads a child off to another site.

- **files:** `src/content/pack/<id>.webp` (at most 768 px on the long side, enough for the top of the
  detail range: the maker crops a square and the engine works at 320 px at most) and
  `<id>-thumb.webp` (a 160 px square for the tile). the build gives them hashed names under
  `/assets/`, which the host serves as immutable, and never inlines them (the page shows images from
  its own origin only).
- **loading:** a tile's picture loads lazily as the gallery scrolls to it. the full picture is asked for
  only when that picture is opened, from this origin.
- **offline:** the whole pack is precached with the rest of the build (it is about 1.1 MB), so an
  installed game opens and paints a famous picture with no network. the worker downloads it in the
  background after the first visit, so first paint does not wait for it. each update installs a fresh
  cache and asks for every file again; the host marks `/assets/` immutable, so the browser's own cache
  usually answers the unchanged pictures without the network, but that is the browser's choice. after
  an eviction an update pulls the whole pack again.
- **terms:** the museums and commons state each picture's terms on its source page. nasa's picture
  pages do not; nasa states them once in its media usage guidelines, which each nasa entry names as
  its `terms` page.
- **not in the verifier:** `npm run verify` runs in node, which cannot decode webp, so it does not walk
  the 24 pictures. they go through the same engine as photos, which the verifier does cover, and the
  browser tests make and paint pack pictures.
- **making one:** a famous picture goes through the same maker as a photo: the square to paint, style,
  detail (35 to start, the same as a photo) and colors, then the same engine. each famous picture
  keeps one puzzle, saved as `f-<id>`. a started one opens as it was left; "make it new" goes back to
  the maker and replaces it once the new puzzle is made.

## touch

a tap paints the spot under it. a drag that starts on a spot of the chosen color paints along its
path; a drag from anywhere else moves the picture; two fingers zoom and move. on an ipad the second
finger of a pinch lands up to ~60ms after the first, so a touch drag starts painting only after it
has moved past 8px and lasted 150ms; a second finger before that makes a pinch that paints nothing,
and a stroke lifted before then paints the path it took. the hold is timed with `performance.now()`;
the pinch tests stand in for that clock only while they send their events, so they land fingers at
exact times on any machine, and the game itself carries no clock anything else could swap.

in a squares picture whose squares are under 20 css px across on screen (`TAPPABLE`), a finger's tap
paints nothing and zooms in to the square it landed on, to the size "find one" uses, and the next tap
paints. a tap while that zoom is moving does nothing, and the zoom still ends when it was always going
to, so a child who taps quickly never stops it halfway or holds it up. drags paint at any size, and so
do a mouse and a pencil, which can aim. `tests/board.test.mjs` holds the timing, on the board itself in
node with a clock the test moves.

## saves

one slot per picture, `littlesquares:pic:<id>` (`b-<art>-<style>` for ours, `f-<id>` for a famous
picture, `p-...` for a photo): the palette as hex, the labels as base64 runs, and one
bit per spot. everything is checked on load and a bad save is refused whole. a famous picture is saved as kind `pack`,
which must name a picture in the pack; the save format and its version are otherwise unchanged, so every
earlier save loads and writes back exactly as before (`tests/old-saves.json` holds saves made by
0.1.7's code). a save naming a picture later taken out of the pack is kept, unread, like any other. at launch the gallery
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
