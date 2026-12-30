<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { builtinId, fadedThumb, makeBuiltin } from "./content/builtin.ts";
  import { creditLine, PACK, packById, packSaveId, type PackPicture } from "./content/pack.ts";
  import { imageOf, thumbOf } from "./content/packFiles.ts";
  import type { Art } from "./content/pictures.ts";
  import { filledCount, isDone } from "./engine/paint.ts";
  import type { Picture } from "./engine/save.ts";
  import type { Puzzle, Style } from "./engine/types.ts";
  import { installControl } from "./install.ts";
  import { createLibrary, entryOf, newPhotoId, PREFIX, SETTINGS, type Entry } from "./lib/library.ts";
  import { createSound } from "./lib/sound.ts";
  import { readJson, writeJson } from "./lib/storage.ts";
  import { updateControl, type UpdateCheck } from "./pwa.ts";
  import type { Board } from "./ui/board.ts";
  import Done from "./ui/Done.svelte";
  import Gallery from "./ui/Gallery.svelte";
  import Maker from "./ui/Maker.svelte";
  import Painter from "./ui/Painter.svelte";
  import Sheet from "./ui/Sheet.svelte";
  import Thumb from "./ui/Thumb.svelte";

  const ETHOS = "no ads, no lives, no timers, nothing to buy, no accounts, no cookies, nothing sold or shared.";

  const lib = createLibrary();
  const shelf = lib.load();
  const prefs = readJson(SETTINGS, { sound: true });
  const sound = createSound(prefs.sound !== false);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  let entries = $state.raw<Entry[]>(shelf.entries);
  let unreadable = $state(shelf.unreadable);
  let blocked = $state(shelf.blocked);
  let screen = $state<"gallery" | "maker" | "paint" | "done">("gallery");
  let current = $state.raw<Picture | null>(null);
  let fresh = $state(false);
  let saved = $state(!shelf.blocked);
  let notice = $state("");
  let sheet = $state<"" | "about" | "howto" | "ios" | "delete" | "again" | "style" | "pack" | "credits">("");
  let pendingDelete = $state.raw<Entry | null>(null);
  let pendingArt = $state.raw<Art | null>(null);
  let pendingPack = $state.raw<PackPicture | null>(null);
  /** the famous picture the maker is making a puzzle of, or null for a photo */
  let source = $state.raw<PackPicture | null>(null);
  const makerSource = $derived(source && { name: source.name, credit: creditLine(source), url: imageOf(source.id) });
  let soundOn = $state(prefs.sound !== false);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  /** pictures the store would not take: they live here until it does, so they can still be reopened */
  const unsaved = new Map<string, Picture>();

  // ------------------------------------------------------------------ saving
  function store(pic: Picture) {
    entries = [...entries.filter((e) => e.id !== pic.id), entryOf(pic)];
    saved = !blocked && lib.keep(pic);
    if (saved) unsaved.delete(pic.id);
    else unsaved.set(pic.id, pic);
    return saved;
  }
  /** a fill marks the picture dirty and it is written a moment later, or at once when the page goes */
  function painted() {
    if (!current) return;
    current.updated = Date.now();
    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 250);
  }
  function flush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!dirty || !current) return;
    dirty = false;
    store(current);
  }

  // ------------------------------------------------------------------ moving between screens
  function open(pic: Picture) {
    flush();
    current = pic;
    fresh = false;
    sheet = "";
    notice = "";
    screen = isDone(pic.puzzle, pic.filled) ? "done" : "paint";
  }
  /** a gallery entry's whole picture, built only now */
  function openEntry(e: Entry) {
    const pic = unsaved.get(e.id) ?? lib.open(e.id);
    if (pic) return open(pic);
    // gone or changed underneath us (another tab, say): show what is really stored
    reload();
    notice = "That picture could not be opened.";
  }
  function reload() {
    const next = lib.load();
    entries = [...next.entries.filter((e) => !unsaved.has(e.id)), ...[...unsaved.values()].map(entryOf)];
    unreadable = next.unreadable;
  }
  function openArt(art: Art, style: Style) {
    sound.play("tap");
    const id = builtinId(art.id, style);
    const had = entries.find((e) => e.id === id);
    if (had) {
      const pic = unsaved.get(id) ?? lib.open(id);
      if (pic) return open(pic);
      // it was there and now cannot be read: never start a fresh one under its name
      sheet = "";
      reload();
      notice = "That picture could not be opened. It is kept safe.";
      return;
    }
    const puzzle = makeBuiltin(art, style), now = Date.now();
    // a built-in is only saved once something is painted on it
    open({ id, kind: "builtin", art: art.id, puzzle, filled: new Uint8Array(puzzle.regions.length), created: now, updated: now });
  }
  /** a famous picture: one that was started opens as it was left, a new one goes to the maker */
  function openPack(p: PackPicture) {
    if (entries.some((e) => e.id === packSaveId(p.id))) {
      pendingPack = p;
      sheet = "pack";
    } else makePack(p);
  }
  function makePack(p: PackPicture) {
    sound.play("tap");
    sheet = "";
    notice = "";
    source = p;
    screen = "maker";
  }
  function keepPainting(p: PackPicture) {
    sound.play("tap");
    const id = packSaveId(p.id);
    const pic = unsaved.get(id) ?? lib.open(id);
    if (pic) return open(pic);
    // it was there and now cannot be read: it is kept safe, and a new one is only made on purpose
    sheet = "";
    reload();
    notice = "That picture could not be opened. It is kept safe.";
  }
  function made(puzzle: Puzzle) {
    const now = Date.now(), from = source;
    source = null;
    // a famous picture keeps one puzzle, saved under its own name, the way our pictures do
    const pic: Picture = from
      ? { id: packSaveId(from.id), kind: "pack", art: from.id, puzzle, filled: new Uint8Array(puzzle.regions.length), created: now, updated: now }
      : { id: newPhotoId(), kind: "photo", art: null, puzzle, filled: new Uint8Array(puzzle.regions.length), created: now, updated: now };
    store(pic);
    open(pic);
  }
  function toGallery() {
    flush();
    sound.play("tap");
    sheet = "";
    screen = "gallery";
    current = null;
    source = null;
  }
  function finished() {
    flush();
    if (current) store(current);
    fresh = true;
    screen = "done";
  }
  function again() {
    if (!current) return;
    current.filled.fill(0);
    current.updated = Date.now();
    store(current);
    sheet = "";
    fresh = false;
    screen = "paint";
  }
  function remove() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    pendingDelete = null;
    sheet = "";
    // the stored copy is always asked to go, even for a picture whose last save failed: an older save
    // of it may still be there, and only the store can say it is gone. a blocked store holds nothing
    // this tab could have written. the copy held here only goes once the picture really has, so a
    // delete that fails loses no painting
    const gone = blocked || lib.forget(id);
    if (gone) {
      unsaved.delete(id);
      entries = entries.filter((e) => e.id !== id);
      notice = "";
    } else notice = "That picture could not be deleted right now. Try again in a moment.";
  }
  function setSound(on: boolean) {
    soundOn = on;
    writeJson(SETTINGS, { sound: on });
    sound.set(on);
  }
  const startedOf = (art: Art, style: Style) => entries.find((e) => e.id === builtinId(art.id, style)) ?? null;
  const packCredit = (pic: Picture) => {
    const p = pic.kind === "pack" && pic.art ? packById(pic.art) : null;
    return p ? creditLine(p) : "";
  };
  const progress = (e: Entry | null) =>
    !e ? "not started" : !e.painted ? "ready to paint" : e.done ? "done" : `${e.percent}% painted`;

  // ------------------------------------------------------------------ shell
  let installVisible = $state(false);
  let updateReady = $state(false);
  let updateNote = $state("");
  let install: ReturnType<typeof installControl>;
  let updates: ReturnType<typeof updateControl>;
  async function checkUpdate() {
    updateNote = "Checking...";
    const result: UpdateCheck = await updates.check();
    updateNote = result === "current" ? "You have the newest version." : result === "newer" ? "A new version is ready." : "Could not check right now.";
  }
  async function applyUpdate() {
    try {
      flush();
      await updates.apply();
    } catch {
      updateNote = "The update did not finish. Try again in a moment.";
    }
  }

  const WAKES = ["pointerup", "touchend", "click", "keydown"];
  const wake = () => sound.wake();
  const visibility = () => {
    sound.setHidden(document.hidden);
    if (document.hidden) flush();
  };
  const leaving = () => flush();
  // another tab changed the pictures: the gallery shows what is really stored
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && !e.key.startsWith(PREFIX)) return;
    if (screen !== "gallery") return;
    reload();
  };
  onMount(() => {
    install = installControl((v) => (installVisible = v), () => (sheet = "ios"));
    updates = updateControl(() => (updateReady = true));
    for (const type of WAKES) addEventListener(type, wake, { capture: true, passive: true });
    document.addEventListener("visibilitychange", visibility);
    addEventListener("pagehide", leaving);
    addEventListener("storage", onStorage);
    const board = () => (window as unknown as { __littlesquaresBoard?: Board }).__littlesquaresBoard;
    // a window into the game for the tests, the same way a player sees it. nothing here changes anything
    (window as unknown as { __littlesquares: unknown }).__littlesquares = {
      state: () => {
        const b = board();
        return {
          screen,
          saved,
          picture: current && {
            id: current.id,
            kind: current.kind,
            art: current.art,
            style: current.puzzle.style,
            w: current.puzzle.w,
            h: current.puzzle.h,
            colors: current.puzzle.palette.length,
            spots: current.puzzle.regions.length,
            filled: filledCount(current.filled),
            done: isDone(current.puzzle, current.filled),
          },
          selected: b?.selected ?? null,
          lastTap: b?.lastTap ?? null,
          view: b && { scale: b.scale, fitScale: b.fitScale, maxScale: b.maxScale },
          pictures: entries.map((e) => ({ id: e.id, kind: e.kind, art: e.art, spots: e.spots, filled: e.painted })),
          /** what the last frame drew: outline segments and numbers */
          drawn: b ? { ...b.drawn } : null,
        };
      },
      /** every spot still to paint, with its number (from 0) */
      todo: () => (current ? current.puzzle.regions.filter((r) => !current!.filled[r.id]).map((r) => ({ id: r.id, color: r.color, x: r.labelPoint[0], y: r.labelPoint[1], radius: r.radius })) : []),
      /** where a spot's number is on the page */
      point: (id: number) => board()?.point(id) ?? null,
    };
  });
  onDestroy(() => {
    flush();
    install?.dispose();
    updates?.dispose();
    sound.dispose();
    if (typeof removeEventListener === "function") {
      for (const type of WAKES) removeEventListener(type, wake, { capture: true });
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("pagehide", leaving);
      removeEventListener("storage", onStorage);
    }
  });
</script>

<span id="version">v{__APP_VERSION__}</span>

{#if screen === "maker"}
  <Maker {sound} source={makerSource} onMade={made} onCancel={toGallery} />
{:else if screen === "paint" && current}
  {#key current.id}
    <Painter picture={current} {sound} {saved} reduced={calm.matches} onPainted={painted} onDone={finished} onBack={toGallery} />
  {/key}
{:else if screen === "done" && current}
  <Done picture={current} {fresh} credit={packCredit(current)} onBack={toGallery} onAgain={() => (sheet = "again")} />
{:else}
  <Gallery
    {entries}
    {unreadable}
    {blocked}
    {notice}
    onMake={() => { sound.play("tap"); notice = ""; source = null; screen = "maker"; }}
    onOpen={(e) => { sound.play("tap"); openEntry(e); }}
    onArt={(a) => { sound.play("tap"); pendingArt = a; sheet = "style"; }}
    onPack={openPack}
    onDelete={(p) => { pendingDelete = p; sheet = "delete"; }}
    onHowto={() => (sheet = "howto")}
    onAbout={() => (sheet = "about")}
  />
{/if}

{#if updateReady}<button class="update" onclick={applyUpdate}>New version, tap to load</button>{/if}

{#if sheet === "about"}
  <Sheet label="about" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">Little Squares</h2>
    <p>Color by number. Paint our own pictures, famous paintings and photos that come with the game, or make one from your own photo. The photo never leaves this device: only the numbered puzzle is kept.</p>
    <div class="sheetbtns">
      <button id="sound" class="secondary" role="switch" aria-checked={soundOn} onclick={() => setSound(!soundOn)}>Sound: {soundOn ? "on" : "off"}</button>
      <button class="secondary" onclick={() => (sheet = "howto")}>How to play</button>
      <button id="credits" class="secondary" onclick={() => (sheet = "credits")}>Picture credits</button>
    </div>
    <p class="version">version {__APP_VERSION__}, build {__BUILD_ID__}</p>
    <div class="sheetbtns">
      <button type="button" id="game-files" class="secondary" onclick={() => location.replace('/transfer.html')}>Save / load files</button>
      <button class="secondary" onclick={checkUpdate}>Check for update</button>
      {#if installVisible}<button id="install" class="secondary" onclick={() => install.prompt()}>Install</button>{/if}
    </div>
    {#if updateNote}<p role="status">{updateNote}</p>{/if}
    <p><a class="licences" href="/licenses.md" target="_blank" rel="noopener">licences</a></p>
    <p class="ethos">{ETHOS}</p>
    <p class="maker-mark">made with <svg aria-hidden="true" class="mark-heart" viewBox="0 0 24 24"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" /></svg><span class="sr">love</span> by
      <a href="https://royashbrook.com" target="_blank" rel="noopener">roy</a> +
      <a href="https://royashbrook.com/agents" target="_blank" rel="noopener">ai</a>
      <span class="mark-tail"><span aria-hidden="true" class="mark-dot">·</span>
      <a href="https://github.com/sponsors/royashbrook" target="_blank" rel="noopener">sponsor me</a></span></p>
    <button id="close" class="primary" onclick={() => (sheet = "")}>Back</button>
  </Sheet>
{:else if sheet === "howto"}
  <Sheet label="how to play" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">How to play</h2>
    <ol class="howto">
      <li><b>Pick a picture.</b> One of ours, a famous one, or make one from a photo.</li>
      <li><b>Pick a color</b> at the bottom. Its spots glow blue.</li>
      <li><b>Tap a spot</b> with the same number to paint it. Or drag your finger over lots of them. Tap tiny squares to zoom in.</li>
      <li><b>Pinch</b> with two fingers to make the picture bigger. Drag to move around.</li>
      <li>Can't find one? Tap <b>Find one</b>.</li>
      <li>There is no hurry and no wrong. Paint until it is all done!</li>
    </ol>
    <button id="close" class="primary" onclick={() => (sheet = "")}>Got it</button>
  </Sheet>
{:else if sheet === "style" && pendingArt}
  {@const art = pendingArt}
  <Sheet label="squares or shapes" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">{art.name}</h2>
    <p>How do you want to paint it?</p>
    <div class="styles">
      {#each ["squares", "shapes"] as const as s (s)}
        {@const had = startedOf(art, s)}
        <button id={`pick-${s}`} onclick={() => openArt(art, s)}>
          <Thumb thumb={had && had.painted ? had.thumb : fadedThumb(art, s)} />
          <b>{s === "squares" ? "Squares" : "Shapes"}</b>
          <span>{progress(had)}</span>
        </button>
      {/each}
    </div>
    <button id="close" class="secondary" onclick={() => (sheet = "")}>Back</button>
  </Sheet>
{:else if sheet === "pack" && pendingPack}
  {@const p = pendingPack}
  {@const had = entries.find((e) => e.id === packSaveId(p.id)) ?? null}
  <Sheet label={p.name} onClose={() => (sheet = "")}>
    <h2 class="sheet-title">{p.name}</h2>
    <div class="packpick">
      {#if had && had.painted}<Thumb thumb={had.thumb} />{:else}<img class="art" src={thumbOf(p.id)} alt="" width="160" height="160" />{/if}
      <span>{progress(had)}</span>
    </div>
    <p class="credit">{creditLine(p)}</p>
    <button id="pack-keep" class="primary" onclick={() => keepPainting(p)}>{had?.done ? "See it" : had?.painted ? "Keep painting" : "Start painting"}</button>
    <button id="pack-new" class="secondary" onclick={() => makePack(p)}>Make it new</button>
    <p class="hint">Make it new picks new spots and starts it fresh.</p>
    <button id="close" class="secondary" onclick={() => (sheet = "")}>Back</button>
  </Sheet>
{:else if sheet === "credits"}
  <Sheet label="picture credits" onClose={() => (sheet = "about")}>
    <h2 class="sheet-title">Picture credits</h2>
    <p>The famous pictures are old paintings, prints and photos that are free for everyone to use: they are in the public domain, or their owners gave them to it. Each copy came from the page named below it.</p>
    <ul class="credits">
      {#each PACK as p (p.id)}
        <li data-pack={p.id}><b>{p.name}</b> {creditLine(p)} <span class="src">{decodeURI(p.source)}</span>{#if p.terms}<span class="src">terms: {p.terms}</span>{/if}</li>
      {/each}
    </ul>
    <button id="close" class="primary" onclick={() => (sheet = "about")}>Back</button>
  </Sheet>
{:else if sheet === "delete" && pendingDelete}
  <Sheet label="delete a picture" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">Delete this picture?</h2>
    <p>It will be gone for good, with all the painting on it.</p>
    <button id="confirm-delete" class="primary" onclick={remove}>Delete it</button>
    <button id="close" class="secondary" onclick={() => (sheet = "")}>Keep it</button>
  </Sheet>
{:else if sheet === "again"}
  <Sheet label="paint it again" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">Paint it again?</h2>
    <p>All the paint comes off so you can start fresh.</p>
    <button id="confirm-again" class="primary" onclick={again}>Start fresh</button>
    <button id="close" class="secondary" onclick={() => (sheet = "")}>Keep it painted</button>
  </Sheet>
{:else if sheet === "ios"}
  <Sheet label="install" onClose={() => (sheet = "")}>
    <h2 class="sheet-title">Install Little Squares</h2>
    <p>In Safari, tap the <b>share</b> button, then <b>Add to Home Screen</b>.</p>
    <button id="close" class="primary" onclick={() => (sheet = "")}>Back</button>
  </Sheet>
{/if}
