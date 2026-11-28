<script lang="ts">
  import type { Puzzle } from "../engine/types.ts";
  import { drawFaded, drawPicture } from "./draw.ts";
  // a small picture: painted spots in color, the rest pale. a fresh built-in shows its art faded
  let { puzzle, filled, faded = false, stamp = 0 }: { puzzle: Puzzle; filled: Uint8Array | null; faded?: boolean; stamp?: number } = $props();
  let canvas = $state<HTMLCanvasElement>();
  $effect(() => {
    void stamp;
    if (!canvas) return;
    if (faded) drawFaded(canvas, puzzle);
    else drawPicture(canvas, puzzle, filled);
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>
