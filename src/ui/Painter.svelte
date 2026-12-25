<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import { lightness } from "../engine/color.ts";
  import { findOne, isDone, nextColor, paintedArea, percentOf, remaining, startColor } from "../engine/paint.ts";
  import type { Picture } from "../engine/save.ts";
  import type { Sound } from "../lib/sound.ts";
  import { Board } from "./board.ts";

  let {
    picture,
    sound,
    saved,
    reduced,
    onPainted,
    onDone,
    onBack,
  }: {
    picture: Picture;
    sound: Sound;
    saved: boolean;
    reduced: boolean;
    onPainted: () => void;
    onDone: () => void;
    onBack: () => void;
  } = $props();

  // the painter is made fresh for each picture (keyed by its id), so it holds on to that one
  const p = untrack(() => picture.puzzle);
  const filled = untrack(() => picture.filled);
  let left = $state(remaining(p, filled));
  let area = $state(paintedArea(p, filled));
  let selected = $state(startColor(p, filled));
  let wiggle = $state(false);
  let hint = $state("");
  let canvas = $state<HTMLCanvasElement>();
  let stage = $state<HTMLDivElement>();
  let palette = $state<HTMLDivElement>();
  let board: Board | null = null;
  let lastFound = -1;
  let wiggleTimer: ReturnType<typeof setTimeout> | undefined;
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: ResizeObserver | undefined;

  const percent = $derived(percentOf(area, p.w * p.h));

  // the tray's sizes, the same as app.css: a row of full-size crayons where they all fit (an ipad), and
  // where they do not (a phone), as many to a row as still make a good target, on as few rows as that
  // takes, so a child reaches every color without swiping the tray
  const SWATCH = 58, GAP = 10, PAD = 14, SNUG_GAP = 8, SNUG_PAD = 8, COMFY = 48, SMALLEST = 44;
  let tray = $state<{ cols: number; size: number } | null>(null);
  function layoutTray() {
    if (!palette) return;
    const n = p.palette.length, width = palette.clientWidth;
    if (width < 1 || n * SWATCH + (n - 1) * GAP + 2 * PAD <= width) {
      tray = null;
      return;
    }
    // on its side a phone's picture is held by the board's height, so every row and every pixel of
    // tray height comes out of the picture: as few rows as 44px crayons allow, and no bigger than
    // they need to be. standing up the picture is held by the width, so the crayons can be bigger
    const painter = palette.parentElement;
    const side = !!painter && painter.clientWidth > painter.clientHeight;
    const room = width - 2 * SNUG_PAD;
    const size = (rows: number) => {
      const cols = Math.ceil(n / rows);
      return Math.floor((room - SNUG_GAP * (cols - 1)) / cols);
    };
    let rows = 1;
    while (rows < n && size(rows) < (side ? SMALLEST : COMFY)) rows++;
    // a third row costs the picture room: a little smaller is better, as long as it is still a target
    if (!side && rows > 2 && size(rows - 1) >= SMALLEST) rows--;
    const most = side && rows > 1 ? COMFY : SWATCH;
    const next = { cols: Math.ceil(n / rows), size: Math.min(most, size(rows)) };
    if (tray?.cols !== next.cols || tray?.size !== next.size) tray = next;
  }

  function pick(c: number, quiet = false) {
    if (!quiet) hint = "";
    selected = c;
    board?.select(c);
    lastFound = -1;
    if (!quiet) sound.play("tap");
    showSwatch(c);
  }
  /** keeps the chosen swatch in view on a phone, where the tray shows only some of the colors */
  const showSwatch = (c: number) =>
    palette?.querySelector<HTMLElement>(`[data-color="${c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });

  function painted(id: number) {
    const c = p.regions[id].color;
    left[c] -= 1;
    area += p.regions[id].area;
    onPainted();
    if (isDone(p, filled)) {
      sound.play("win");
      onDone();
      return;
    }
    if (left[c] === 0) {
      sound.play("color");
      pick(nextColor(p, filled, c), true);
    } else sound.play("fill");
  }

  function wrong() {
    sound.play("wrong");
    wiggle = false;
    if (wiggleTimer) clearTimeout(wiggleTimer);
    requestAnimationFrame(() => {
      wiggle = true;
      wiggleTimer = setTimeout(() => (wiggle = false), 340);
    });
  }

  /** zooms to the next spot of the chosen color; when that color is all done, it moves on to the
   * next color with spots left and says so, rather than doing nothing */
  function find() {
    sound.play("tap");
    if (!board) return;
    if (left[selected] === 0) {
      const next = nextColor(p, filled, selected);
      if (next === selected) return;
      hint = `All the ${selected + 1}s are done. Here is a ${next + 1}.`;
      if (hintTimer) clearTimeout(hintTimer);
      hintTimer = setTimeout(() => (hint = ""), 4000);
      pick(next, true);
    } else hint = "";
    const id = findOne(p, filled, selected, lastFound);
    if (id < 0) return;
    lastFound = id;
    board.show(id);
  }

  onMount(() => {
    if (!canvas || !stage) return;
    board = new Board(canvas, p, filled, selected, { filled: painted, wrong, moved: () => {} });
    board.reduced = reduced;
    const host = stage;
    // a change of tray rows changes the board's height, which this sees again and sizes the picture to
    observer = new ResizeObserver(() => {
      layoutTray();
      board?.resize(host.clientWidth, host.clientHeight);
    });
    observer.observe(host);
    if (palette) observer.observe(palette);
    layoutTray();
    board.resize(host.clientWidth, host.clientHeight);
    // the color picked for you may be past the end of a phone's tray
    showSwatch(selected);
    (window as unknown as { __littlesquaresBoard?: Board }).__littlesquaresBoard = board;
  });
  onDestroy(() => {
    observer?.disconnect();
    board?.destroy();
    if (wiggleTimer) clearTimeout(wiggleTimer);
    if (hintTimer) clearTimeout(hintTimer);
    const w = window as unknown as { __littlesquaresBoard?: Board };
    if (w.__littlesquaresBoard === board) delete w.__littlesquaresBoard;
  });
</script>

<main class="painter">
  <div class="paintbar">
    <button id="back" class="secondary iconbtn" aria-label="back to pictures" onclick={onBack}>
      <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <span class="progress" id="progress" aria-live="polite">{percent}% <span class="word">painted</span></span>
    <button id="fit" class="secondary iconbtn" aria-label="see the whole picture" onclick={() => board?.fit()}>
      <svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
    </button>
    <button id="find" class="primary iconbtn" onclick={find}>
      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M16 16l4 4" /></svg>Find one
    </button>
  </div>
  <div class="stage" class:wiggle bind:this={stage}>
    <canvas bind:this={canvas} aria-label="the picture to paint"></canvas>
    {#if !saved}<p class="note" role="status">Not saving right now. The device may be full: deleting an old picture makes room.</p>
    {:else if hint}<p class="note" id="hint" role="status">{hint}</p>{/if}
  </div>
  <div
    class="palette"
    class:snug={!!tray}
    style:--row={tray ? `${tray.cols * tray.size + (tray.cols - 1) * SNUG_GAP}px` : undefined}
    style:--swatch={tray ? `${tray.size}px` : undefined}
    bind:this={palette}
    role="toolbar"
    aria-label="colors"
  >
    {#each p.palette as c, i (i)}
      <button
        class="swatch"
        class:light={lightness(c) > 58}
        class:dark={lightness(c) <= 58}
        class:done={left[i] === 0}
        data-color={i}
        style:background={`rgb(${c[0]}, ${c[1]}, ${c[2]})`}
        aria-pressed={selected === i}
        aria-label={left[i] === 0 ? `color ${i + 1}, all done` : `color ${i + 1}, ${left[i]} left`}
        onclick={() => pick(i)}
      >
        {i + 1}
        {#if left[i] === 0}<span class="tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg></span>{/if}
      </button>
    {/each}
  </div>
</main>
