// where the pictures live on this device: one storage slot each, so one bad or oversized save never
// touches the others. a slot that cannot be read is left exactly where it is and never written over.
import { ART_IDS } from "../content/pictures.ts";
import { fromSave, toSave, type Picture } from "../engine/save.ts";
import { keysWith, removeSlot, tryReadSlot, writeSlot } from "./storage.ts";

export const PREFIX = "paintpatch:pic:";
export const SETTINGS = "paintpatch:settings";

export interface Shelf {
  pictures: Picture[];
  /** slots this version cannot read. they stay as they are */
  unreadable: number;
  /** the store would not even answer */
  blocked: boolean;
}

export function loadShelf(): Shelf {
  const keys = keysWith(PREFIX);
  if (!keys) return { pictures: [], unreadable: 0, blocked: true };
  const pictures: Picture[] = [];
  let unreadable = 0;
  for (const key of keys) {
    const raw = tryReadSlot(key);
    const pic = raw ? fromSave(raw, ART_IDS) : null;
    if (pic && key === PREFIX + pic.id) pictures.push(pic);
    else unreadable++;
  }
  return { pictures, unreadable, blocked: false };
}

/** whether the picture is really on the device after this */
export const keep = (pic: Picture) => writeSlot(PREFIX + pic.id, toSave(pic));
export const forget = (id: string) => removeSlot(PREFIX + id);

export function newPhotoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `p-${Date.now().toString(36)}-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
