<script lang="ts">
  import type { Picture } from "../engine/save.ts";
  import { drawLabels } from "./draw.ts";
  // the finished picture, clean: no lines and no numbers, just the colors
  let { picture, fresh, credit = "", onBack, onAgain }: { picture: Picture; fresh: boolean; credit?: string; onBack: () => void; onAgain: () => void } = $props();
  let canvas = $state<HTMLCanvasElement>();
  $effect(() => {
    if (canvas) drawLabels(canvas, picture.puzzle);
  });
  const hues = ["#ff8a6b", "#ffd45c", "#7cc7ea", "#8e5bd6", "#6cbf5a", "#ff8fc0"];
</script>

<main class="done">
  {#if fresh}
    <div class="confetti" aria-hidden="true">
      {#each Array(24) as _, i (i)}<i style:--c={i} style:--hue={hues[i % hues.length]}></i>{/each}
    </div>
  {/if}
  <h1>{fresh ? "You did it!" : "All painted"}</h1>
  <canvas class="finished" bind:this={canvas} aria-label="your finished picture"></canvas>
  {#if credit}<p class="credit" id="credit">{credit}</p>{/if}
  <div class="donebtns">
    <button id="done-back" class="primary" onclick={onBack}>More pictures</button>
    <button id="again" class="secondary" onclick={onAgain}>Paint it again</button>
  </div>
</main>
