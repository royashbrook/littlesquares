<script lang="ts">
  import { builtinId, makeBuiltin } from "../content/builtin.ts";
  import { ARTS, type Art } from "../content/pictures.ts";
  import { filledCount, isDone } from "../engine/paint.ts";
  import type { Picture } from "../engine/save.ts";
  import Thumb from "./Thumb.svelte";

  let {
    pictures,
    stamp,
    unreadable,
    blocked,
    onMake,
    onOpen,
    onArt,
    onDelete,
    onHowto,
    onAbout,
  }: {
    pictures: Picture[];
    stamp: number;
    unreadable: number;
    blocked: boolean;
    onMake: () => void;
    onOpen: (p: Picture) => void;
    onArt: (a: Art) => void;
    onDelete: (p: Picture) => void;
    onHowto: () => void;
    onAbout: () => void;
  } = $props();

  const mine = $derived(pictures.filter((p) => p.kind === "photo").sort((a, b) => b.updated - a.updated || a.id.localeCompare(b.id)));
  const faded = new Map(ARTS.map((a) => [a.id, makeBuiltin(a, "squares")]));
  /** the built-in's most recent picture with any paint on it, if there is one */
  const startedFor = (art: Art) =>
    pictures.filter((p) => p.kind === "builtin" && p.art === art.id && filledCount(p.filled) > 0).sort((a, b) => b.updated - a.updated)[0] ?? null;
  const pct = (p: Picture) => Math.floor((filledCount(p.filled) / p.puzzle.regions.length) * 100);
  const doneArt = (art: Art) => ["squares", "shapes"].some((s) => {
    const p = pictures.find((q) => q.id === builtinId(art.id, s as "squares" | "shapes"));
    return p && isDone(p.puzzle, p.filled);
  });
</script>

<main class="gallery">
  <div class="topbar">
    <h1 class="wordmark">Paint Patch</h1>
    <button id="howto" class="secondary" onclick={onHowto}>How to play</button>
    <button id="about" class="secondary" onclick={onAbout}>About</button>
  </div>
  <div class="shelf" id="shelf">
    {#if unreadable}<p class="note" role="status">{unreadable === 1 ? "One picture" : `${unreadable} pictures`} could not be read. {unreadable === 1 ? "It is" : "They are"} kept safe and nothing will write over {unreadable === 1 ? "it" : "them"}.</p>{/if}
    {#if blocked}<p class="note" role="status">This browser is not saving, but you can still paint.</p>{/if}
    <button id="make" class="make" onclick={onMake}>
      <svg viewBox="0 0 24 24"><path d="M3 8h3.5l2-3h7l2 3H21v12H3z" /><circle cx="12" cy="13.5" r="4" /></svg>
      <span>Make one from a photo</span>
    </button>
    {#if mine.length}
      <h2>Your pictures</h2>
      <div class="tiles" id="mine">
        {#each mine as p (p.id)}
          <div class="tile" data-id={p.id}>
            <button class="open" aria-label={isDone(p.puzzle, p.filled) ? "your picture, all painted" : `your picture, ${pct(p)}% painted`} onclick={() => onOpen(p)}>
              <Thumb puzzle={p.puzzle} filled={p.filled} {stamp} />
              <span class="tilename">
                {#if isDone(p.puzzle, p.filled)}<span class="badge done">done</span>{:else}<span class="badge">{pct(p)}%</span>{/if}
              </span>
            </button>
            <button class="del" aria-label="delete this picture" onclick={() => onDelete(p)}>
              <svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></svg>
            </button>
          </div>
        {/each}
      </div>
    {/if}
    <h2>Our pictures</h2>
    <div class="tiles" id="ours">
      {#each ARTS as art (art.id)}
        {@const started = startedFor(art)}
        <div class="tile" data-art={art.id}>
          <button class="open" aria-label={art.name} onclick={() => onArt(art)}>
            {#if started}
              <Thumb puzzle={started.puzzle} filled={started.filled} {stamp} />
            {:else}
              <Thumb puzzle={faded.get(art.id)!} filled={null} faded />
            {/if}
            <span class="tilename">{art.name}
              {#if doneArt(art)}<span class="badge done">done</span>{:else if started}<span class="badge">{pct(started)}%</span>{/if}
            </span>
          </button>
        </div>
      {/each}
    </div>
  </div>
</main>
