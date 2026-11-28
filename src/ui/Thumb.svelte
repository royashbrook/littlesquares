<script lang="ts">
  import type { Thumb } from "../engine/thumb.ts";
  import { drawThumb } from "./draw.ts";
  // a small picture for a tile: painted spots in color, the rest pale, or a fresh built-in faded
  let { thumb }: { thumb: Thumb } = $props();
  let canvas = $state<HTMLCanvasElement>();
  $effect(() => {
    if (canvas) drawThumb(canvas, thumb);
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>
