<script lang="ts" module>
  /** a famous picture from the pack, bundled with the game, made into a puzzle the same way as a photo */
  export interface Source {
    name: string;
    credit: string;
    url: string;
  }
</script>

<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { fromLabels, makePuzzle } from "../engine/puzzle.ts";
  import type { Puzzle, Raster, Style } from "../engine/types.ts";
  import type { Sound } from "../lib/sound.ts";
  import { drawLabels } from "./draw.ts";
  import { clampCrop, cropRaster, drop, readPhoto, startCrop, type Crop } from "./photo.ts";
  import type { PreviewJob, PreviewResult } from "./preview.worker.ts";

  let { sound, source = null, onMade, onCancel }: { sound: Sound; source?: Source | null; onMade: (p: Puzzle) => void; onCancel: () => void } = $props();

  let photo: HTMLCanvasElement | null = null;
  let has = $state(false);
  let problem = $state("");
  let reading = $state(false);
  let crop = $state<Crop>({ x: 0, y: 0, size: 1 });
  let closer = $state(1);
  let detail = $state(35);
  let colors = $state(10);
  let style = $state<Style>("shapes");
  let preview = $state.raw<Omit<PreviewResult, "seq"> | null>(null);
  let working = $state(false);
  let worker: Worker | null = null;
  let noWorker = false;
  let seq = 0;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  /** the biggest preview takes well under a second on a tablet; five is a worker that is not coming back */
  const WORKER_WAIT = 5000;
  let cropCanvas = $state<HTMLCanvasElement>();
  let cropBox = $state<HTMLDivElement>();
  let previewCanvas = $state<HTMLCanvasElement>();
  let fileInput = $state<HTMLInputElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let raster: Raster | null = null;
  let rasterFor = "";
  let gone = false;

  async function chosen(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // the file itself is let go of straight away; only the shrunk copy is kept, in memory
    input.value = "";
    if (!file) return;
    await take(file, "That photo could not be opened. Try another one.");
  }
  /** a pack picture is one of the game's own files, from this origin (and offline, from the cache) */
  onMount(async () => {
    if (!source) return;
    const url = source.url;
    await take(async () => {
      const r = await fetch(url);
      if (!r.ok) throw Error(String(r.status));
      return r.blob();
    }, "That picture could not be opened right now. Try again in a moment.");
  });
  async function take(file: Blob | (() => Promise<Blob>), failed: string) {
    problem = "";
    reading = true;
    try {
      // the new photo is read on the side: if it cannot be opened, the one already here stays
      const next = await readPhoto(typeof file === "function" ? await file() : file);
      // the screen was left while the picture was read
      if (gone) return drop(next);
      drop(photo);
      photo = next;
      crop = startCrop(photo);
      closer = 1;
      has = true;
      raster = null;
      requestAnimationFrame(drawCrop);
      later(0);
    } catch {
      problem = failed;
    } finally {
      reading = false;
    }
  }

  function drawCrop() {
    if (!photo || !cropCanvas || !cropBox) return;
    const side = Math.max(1, Math.round(cropBox.clientWidth * Math.min(2, devicePixelRatio || 1)));
    cropCanvas.width = cropCanvas.height = side;
    const ctx = cropCanvas.getContext("2d")!;
    const k = side / Math.max(photo.width, photo.height);
    const dx = (side - photo.width * k) / 2, dy = (side - photo.height * k) / 2;
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(photo, dx, dy, photo.width * k, photo.height * k);
    // everything outside the square is dimmed, the square gets a frame
    ctx.fillStyle = "rgba(40, 32, 60, 0.55)";
    const x = dx + crop.x * k, y = dy + crop.y * k, s = crop.size * k;
    ctx.beginPath();
    ctx.rect(0, 0, side, side);
    ctx.rect(x, y + s, s, -s);
    ctx.fill("evenodd");
    ctx.lineWidth = Math.max(3, side / 160);
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(x, y, s, s);
  }

  // dragging the square
  let dragFrom: { x: number; y: number; crop: Crop } | null = null;
  function cropDown(e: PointerEvent) {
    if (!photo) return;
    e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* fine without */ }
    dragFrom = { x: e.clientX, y: e.clientY, crop: { ...crop } };
  }
  function cropMove(e: PointerEvent) {
    if (!dragFrom || !photo || !cropBox) return;
    const k = cropBox.clientWidth / Math.max(photo.width, photo.height);
    crop = clampCrop(photo, { ...dragFrom.crop, x: dragFrom.crop.x + (e.clientX - dragFrom.x) / k, y: dragFrom.crop.y + (e.clientY - dragFrom.y) / k });
    drawCrop();
  }
  function cropUp() {
    if (!dragFrom) return;
    dragFrom = null;
    later();
  }
  function zoomCrop() {
    if (!photo) return;
    const mid = { x: crop.x + crop.size / 2, y: crop.y + crop.size / 2 };
    const size = Math.min(photo.width, photo.height) / closer;
    crop = clampCrop(photo, { x: mid.x - size / 2, y: mid.y - size / 2, size });
    drawCrop();
    later();
  }

  /** the preview follows every change, a moment after the last one */
  function later(ms = 140) {
    if (timer) clearTimeout(timer);
    working = true;
    timer = setTimeout(build, ms);
  }
  /** the engine runs in a worker, so the screen stays smooth while a big preview is made */
  function engine(): Worker | null {
    if (worker || noWorker) return worker;
    try {
      worker = new Worker(new URL("./preview.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<PreviewResult>) => {
        // only the answer to the newest question counts, and only once no newer change is waiting
        if (e.data.seq !== seq || timer) return;
        clearTimeout(waiting);
        const { seq: _, ...rest } = e.data;
        preview = rest;
        working = false;
      };
      worker.onerror = () => {
        // no worker here after all: the same engine runs on the page instead
        worker?.terminate();
        worker = null;
        noWorker = true;
        build();
      };
    } catch {
      noWorker = true;
    }
    return worker;
  }
  function build() {
    timer = undefined;
    if (!photo) return;
    const key = `${Math.round(crop.x)},${Math.round(crop.y)},${Math.round(crop.size)}`;
    if (!raster || key !== rasterFor) {
      raster = cropRaster(photo, crop);
      rasterFor = key;
    }
    const job: PreviewJob = { seq: ++seq, raster: { width: raster.width, height: raster.height, data: raster.data.slice() }, style, colors, detail: detail / 100 };
    const w = engine();
    if (w) {
      w.postMessage(job, [job.raster.data.buffer]);
      // a worker that never answers must not leave the screen stuck: after a generous wait the
      // page makes the preview itself, and keeps doing so
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        if (job.seq !== seq || timer || !working) return;
        worker?.terminate();
        worker = null;
        noWorker = true;
        build();
      }, WORKER_WAIT);
      return;
    }
    const p = makePuzzle(job.raster, job);
    preview = { style: p.style, w: p.w, h: p.h, palette: p.palette, labels: p.labels, spots: p.regions.length };
    working = false;
  }
  $effect(() => {
    if (previewCanvas && preview) drawLabels(previewCanvas, preview);
  });

  function setStyle(s: Style) {
    sound.play("tap");
    style = s;
    later(0);
  }
  function setColors(n: number) {
    sound.play("tap");
    colors = Math.min(16, Math.max(6, n));
    later();
  }
  function make() {
    if (!preview || working) return;
    sound.play("tap");
    const made: Puzzle = fromLabels(preview.style, preview.w, preview.h, preview.palette, preview.labels);
    forget();
    onMade(made);
  }
  /** nothing of the photo is kept once this screen is done with it */
  function forget() {
    if (timer) clearTimeout(timer);
    clearTimeout(waiting);
    worker?.terminate();
    worker = null;
    seq++;
    drop(photo);
    drop(cropCanvas);
    photo = null;
    raster = null;
    has = false;
  }
  onDestroy(() => {
    gone = true;
    forget();
  });
</script>

<main class="maker">
  <div class="topbar">
    <button id="maker-back" class="secondary iconbtn" aria-label="back to pictures" onclick={() => { forget(); onCancel(); }}>
      <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <h1 class="wordmark">{source ? source.name : "Make one"}</h1>
  </div>
  <div class="makebody">
    <div class="choose">
      {#if source}
        <p>{has ? "Drag the square to pick the part you want." : "Getting the picture..."}</p>
        <p class="credit" id="credit">{source.credit}</p>
      {:else}
        <p>{has ? "Drag the square to pick the part you want." : "Pick a photo, or take a new one. It stays on this device."}</p>
        <label class="filebtn">
          <svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          {has ? "Pick another photo" : "Pick a photo"}
          <input id="photo" bind:this={fileInput} type="file" accept="image/*" onchange={chosen} />
        </label>
        {#if reading}<p role="status">Opening the photo...</p>{/if}
      {/if}
      {#if problem}<p class="note" role="status">{problem}</p>{/if}
    </div>
    {#if has}
      <section class="panel">
        <h2>Your square</h2>
        <div class="crop" bind:this={cropBox} onpointerdown={cropDown} onpointermove={cropMove} onpointerup={cropUp} onpointercancel={cropUp} role="presentation">
          <canvas bind:this={cropCanvas} aria-label="your photo, with the square you picked"></canvas>
        </div>
        <div class="row">
          <label for="closer">Closer</label>
          <input id="closer" type="range" min="1" max="3" step="0.05" bind:value={closer} oninput={zoomCrop} />
        </div>
      </section>
      <section class="panel">
        <h2>Your puzzle</h2>
        <canvas class="preview" bind:this={previewCanvas} aria-label="how it will look when it is all painted"></canvas>
        <p class="count" id="spots" role="status">{working || !preview ? "Getting it ready..." : `${preview.spots} spots, ${preview.palette.length} colors`}</p>
        <div class="row">
          <span class="label">Style</span>
          <span class="seg">
            <button id="style-squares" aria-pressed={style === "squares"} onclick={() => setStyle("squares")}>Squares</button>
            <button id="style-shapes" aria-pressed={style === "shapes"} onclick={() => setStyle("shapes")}>Shapes</button>
          </span>
        </div>
        <div>
          <div class="row">
            <label for="detail">Detail</label>
            <input id="detail" type="range" min="0" max="100" step="1" bind:value={detail} oninput={() => later()} />
          </div>
          <div class="ends"><span>big spots</span><span>tiny spots</span></div>
        </div>
        <div class="row">
          <span class="label">Colors</span>
          <span class="stepper">
            <button id="fewer" class="secondary" aria-label="fewer colors" disabled={colors <= 6} onclick={() => setColors(colors - 1)}>-</button>
            <output id="colors" aria-live="polite">{colors}</output>
            <button id="more" class="secondary" aria-label="more colors" disabled={colors >= 16} onclick={() => setColors(colors + 1)}>+</button>
          </span>
        </div>
        <button id="make-it" class="primary" disabled={!preview || working} onclick={make}>Make it!</button>
      </section>
    {/if}
  </div>
</main>
