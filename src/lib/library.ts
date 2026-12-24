// where the pictures live on this device: one storage slot each, so one bad or oversized save never
// touches the others. a slot that cannot be read is never written over: before a picture with the
// same name is saved, the old slot is copied to a side slot, and if that copy cannot be made the
// picture is not saved at all.
//
// the gallery holds an entry per picture (a few numbers and a small thumbnail), never the puzzle. a
// picture's puzzle is only built when it is opened, so launch costs the same with one picture or many.
import { PACK_IDS } from "../content/pack.ts";
import { ART_IDS } from "../content/pictures.ts";
import { filledCount, isDone, paintedArea, percentOf } from "../engine/paint.ts";
import { checkSave, fromSave, toSave, type Checked, type Kind, type Picture } from "../engine/save.ts";
import { thumbnail, type Thumb } from "../engine/thumb.ts";
import type { Style } from "../engine/types.ts";
import { keysWith, removeSlot, tryReadSlot, writeSlot } from "./storage.ts";

export const PREFIX = "littlesquares:pic:";
export const KEPT = "littlesquares:kept:";
export const SETTINGS = "littlesquares:settings";
const MAX_KEPT = 20;

export interface Entry {
  id: string;
  kind: Kind;
  art: string | null;
  style: Style;
  spots: number;
  painted: number;
  /** whole percent of the picture's area painted, the number the player sees */
  percent: number;
  done: boolean;
  updated: number;
  thumb: Thumb;
}

export interface Shelf {
  entries: Entry[];
  /** slots this version cannot read, and old ones set aside. none of them is ever written over */
  unreadable: number;
  /** the store would not even answer */
  blocked: boolean;
}

export function entryOf(pic: Picture): Entry {
  const p = pic.puzzle, painted = filledCount(pic.filled);
  return {
    id: pic.id, kind: pic.kind, art: pic.art, style: p.style, spots: p.regions.length, painted,
    percent: percentOf(paintedArea(p, pic.filled), p.w * p.h), done: isDone(p, pic.filled), updated: pic.updated,
    thumb: thumbnail(p.w, p.h, p.palette, p.labels, (i) => pic.filled[p.regionOf[i]] === 1),
  };
}

function entryOfChecked(c: Checked): Entry {
  const painted = filledCount(c.filled), of = c.regionOf, size = c.w * c.h;
  const on = of ? (i: number) => c.filled[of[i]] === 1 : (i: number) => c.filled[i] === 1;
  let area = 0;
  for (let i = 0; i < size; i++) if (on(i)) area++;
  return {
    id: c.id, kind: c.kind, art: c.art, style: c.style, spots: c.filled.length, painted,
    percent: percentOf(area, size), done: painted === c.filled.length, updated: c.updated,
    thumb: thumbnail(c.w, c.h, c.palette, c.labels, on),
  };
}

export function newPhotoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `p-${Date.now().toString(36)}-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function createLibrary() {
  /** slots that held something this version could not read */
  const unreadable = new Set<string>();
  /** the last text this tab wrote to each slot: anything else found there is checked before a write */
  const written = new Map<string, string>();

  /** copies an unreadable slot somewhere nothing writes, once; true only when the copy is really there */
  function keepAside(id: string, raw: string): boolean {
    for (let i = 0; i < MAX_KEPT; i++) {
      const key = i === 0 ? KEPT + id : `${KEPT}${id}:${i}`;
      const there = tryReadSlot(key);
      if (there === undefined) return false;
      if (there === raw) return true;
      if (there === null) return writeSlot(key, raw);
    }
    return false;
  }

  return {
    load(): Shelf {
      const keys = keysWith(PREFIX);
      if (!keys) return { entries: [], unreadable: 0, blocked: true };
      const entries: Entry[] = [];
      unreadable.clear();
      for (const key of keys) {
        const raw = tryReadSlot(key);
        const c = raw ? checkSave(raw, ART_IDS, PACK_IDS) : null;
        if (c && key === PREFIX + c.id) entries.push(entryOfChecked(c));
        else unreadable.add(key);
      }
      return { entries, unreadable: unreadable.size + (keysWith(KEPT)?.length ?? 0), blocked: false };
    },
    /** the whole picture, built only now */
    open(id: string): Picture | null {
      const raw = tryReadSlot(PREFIX + id);
      const pic = raw ? fromSave(raw, ART_IDS, PACK_IDS) : null;
      return pic && pic.id === id ? pic : null;
    },
    /** whether the picture is really on the device after this. whatever is in the slot and was not
     * written by this tab (an older version, another tab, a broken write) is read first, and if it
     * is not a readable picture it is set aside before anything is written over it */
    keep(pic: Picture): boolean {
      const key = PREFIX + pic.id;
      const raw = tryReadSlot(key);
      if (raw === undefined) return false;
      if (raw !== null && raw !== written.get(key) && (unreadable.has(key) || !checkSave(raw, ART_IDS, PACK_IDS))) {
        if (!keepAside(pic.id, raw)) return false;
      }
      unreadable.delete(key);
      const next = toSave(pic);
      if (!writeSlot(key, next)) return false;
      written.set(key, next);
      return true;
    },
    /** whether the picture is really gone after this */
    forget(id: string) {
      written.delete(PREFIX + id);
      return removeSlot(PREFIX + id);
    },
  };
}
export type Library = ReturnType<typeof createLibrary>;
