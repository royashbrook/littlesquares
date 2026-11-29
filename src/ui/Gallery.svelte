<script lang="ts">
  import { builtinId, fadedThumb } from "../content/builtin.ts";
  import { PACK, packSaveId, type PackPicture } from "../content/pack.ts";
  import { thumbOf } from "../content/packFiles.ts";
  import { ARTS, type Art } from "../content/pictures.ts";
  import type { Entry } from "../lib/library.ts";
  import Thumb from "./Thumb.svelte";

  let {
    entries,
    unreadable,
    blocked,
    notice,
    onMake,
    onOpen,
    onArt,
    onPack,
    onDelete,
    onHowto,
    onAbout,
  }: {
    entries: Entry[];
    unreadable: number;
    blocked: boolean;
    notice: string;
    onMake: () => void;
    onOpen: (e: Entry) => void;
    onArt: (a: Art) => void;
    onPack: (p: PackPicture) => void;
    onDelete: (e: Entry) => void;
    onHowto: () => void;
    onAbout: () => void;
  } = $props();

  const mine = $derived(entries.filter((e) => e.kind === "photo").sort((a, b) => b.updated - a.updated || a.id.localeCompare(b.id)));
  /** the built-in's most recent picture with any paint on it, if there is one */
  const startedFor = (art: Art) =>
    entries.filter((e) => e.kind === "builtin" && e.art === art.id && e.painted > 0).sort((a, b) => b.updated - a.updated)[0] ?? null;
  const pct = (e: Entry) => Math.floor((e.painted / e.spots) * 100);
  const packEntry = (p: PackPicture) => entries.find((e) => e.id === packSaveId(p.id)) ?? null;
  const doneArt = (art: Art) => entries.some((e) => (e.id === builtinId(art.id, "squares") || e.id === builtinId(art.id, "shapes")) && e.done);
</script>

<main class="gallery">
  <div class="topbar">
    <h1 class="wordmark">Little Squares</h1>
    <button id="howto" class="secondary" onclick={onHowto}>How to play</button>
    <button id="about" class="secondary" onclick={onAbout}>About</button>
  </div>
  <div class="shelf" id="shelf">
    {#if unreadable}<p class="note" role="status">{unreadable === 1 ? "One picture" : `${unreadable} pictures`} could not be read. {unreadable === 1 ? "It is" : "They are"} kept safe and nothing will write over {unreadable === 1 ? "it" : "them"}.</p>{/if}
    {#if blocked}<p class="note" role="status">This browser is not saving, but you can still paint.</p>{/if}
    {#if notice}<p class="note" id="notice" role="status">{notice}</p>{/if}
    <button id="make" class="make" onclick={onMake}>
      <svg viewBox="0 0 24 24"><path d="M3 8h3.5l2-3h7l2 3H21v12H3z" /><circle cx="12" cy="13.5" r="4" /></svg>
      <span>Make one from a photo</span>
    </button>
    {#if mine.length}
      <h2>Your pictures</h2>
      <div class="tiles" id="mine">
        {#each mine as e (e.id)}
          <div class="tile" data-id={e.id}>
            <button class="open" aria-label={e.done ? "your picture, all painted" : `your picture, ${pct(e)}% painted`} onclick={() => onOpen(e)}>
              <Thumb thumb={e.thumb} />
              <span class="tilename">
                {#if e.done}<span class="badge done">done</span>{:else}<span class="badge">{pct(e)}%</span>{/if}
              </span>
            </button>
            <button class="del" aria-label="delete this picture" onclick={() => onDelete(e)}>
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
            <Thumb thumb={started?.thumb ?? fadedThumb(art, "squares")} />
            <span class="tilename">{art.name}
              {#if doneArt(art)}<span class="badge done">done</span>{:else if started}<span class="badge">{pct(started)}%</span>{/if}
            </span>
          </button>
        </div>
      {/each}
    </div>
    <h2>Famous pictures</h2>
    <div class="tiles" id="famous">
      {#each PACK as p (p.id)}
        {@const e = packEntry(p)}
        <div class="tile" data-pack={p.id}>
          <button class="open" aria-label={p.name} onclick={() => onPack(p)}>
            {#if e && e.painted}<Thumb thumb={e.thumb} />
            {:else}<img class="art" src={thumbOf(p.id)} alt="" width="160" height="160" loading="lazy" decoding="async" />{/if}
            <span class="tilename">{p.name}
              {#if e?.done}<span class="badge done">done</span>{:else if e}<span class="badge">{pct(e)}%</span>{/if}
            </span>
          </button>
        </div>
      {/each}
    </div>
  </div>
</main>
