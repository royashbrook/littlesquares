// the painting surface: one canvas, the picture scaled up from a small canvas at its own size, and
// the outlines and numbers drawn only for what is on screen. a fill writes just that spot's pixels.
// touch: tap or drag from a spot of the chosen color to paint; drag from anywhere else to move;
// two fingers to zoom and move. a mouse wheel zooms too.
import { regionAt, smallestWidth } from "../engine/paint.ts";
import type { Puzzle } from "../engine/types.ts";
import { paint, pales } from "./draw.ts";

export interface BoardHooks {
  /** a spot was painted (it is already marked in filled) */
  filled(id: number): void;
  /** a tap on a spot of another number */
  wrong(id: number): void;
  /** the view moved or zoomed */
  moved(): void;
}

/** css pixels across the narrowest spot at full zoom: comfortably more than a 44px finger target */
export const TARGET = 64;
const SLOP = 8;
/** a number is drawn once its spot is this many css pixels from middle to edge */
const READABLE = 8;

type Pt = { x: number; y: number };
type View = { scale: number; ox: number; oy: number };

export class Board {
  scale = 1;
  ox = 0;
  oy = 0;
  fitScale = 1;
  maxScale = 1;
  selected: number;
  lastTap: "none" | "filled" | "wrong" | "already" | "outside" = "none";
  private cw = 0;
  private ch = 0;
  private dpr = 1;
  private base: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private img: ImageData;
  private pale: number[];
  private widest: number;
  private narrowest: number;
  private pointers = new Map<number, Pt>();
  // "ready" is a finger down on a spot it may paint: it paints on lift (a tap) or on moving (a drag),
  // and a second finger arriving first turns it into a pinch that paints nothing
  private mode: "none" | "ready" | "paint" | "maybe" | "pan" | "pinch" = "none";
  private start: Pt = { x: 0, y: 0 };
  private last: Pt = { x: 0, y: 0 };
  private tapAt = -1;
  private pinch0 = { d: 1, mx: 0, my: 0, scale: 1, ox: 0, oy: 0 };
  private frame = 0;
  private anim: { from: View; to: View; t0: number; ms: number } | null = null;
  private ring: { id: number; until: number } | null = null;
  private sized = false;
  private abort = new AbortController();
  reduced = false;

  constructor(private canvas: HTMLCanvasElement, readonly p: Puzzle, readonly filled: Uint8Array, selected: number, private hooks: BoardHooks) {
    this.selected = selected;
    this.base = document.createElement("canvas");
    this.base.width = p.w;
    this.base.height = p.h;
    this.bctx = this.base.getContext("2d")!;
    this.img = this.bctx.createImageData(p.w, p.h);
    this.pale = pales(p);
    paint(this.img, p, filled, selected, this.pale);
    this.bctx.putImageData(this.img, 0, 0);
    this.widest = p.regions.reduce((m, r) => Math.max(m, r.radius), 0);
    this.narrowest = smallestWidth(p);
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, passive = false) =>
      canvas.addEventListener(type, fn as EventListener, { signal: this.abort.signal, passive });
    on("pointerdown", (e) => this.down(e));
    on("pointermove", (e) => this.move(e));
    on("pointerup", (e) => this.up(e));
    on("pointercancel", (e) => this.up(e, true));
    on("lostpointercapture", (e) => this.up(e, true));
    on("wheel", (e) => this.wheel(e));
    // safari's own pinch would zoom the whole page instead of the picture
    for (const type of ["gesturestart", "gesturechange", "touchstart", "touchmove"]) canvas.addEventListener(type, (e) => e.preventDefault(), { signal: this.abort.signal, passive: false });
  }

  destroy() {
    this.abort.abort();
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** the css size of the canvas changed */
  resize(cw: number, ch: number) {
    if (cw < 1 || ch < 1) return;
    const center = this.sized ? this.toPuzzle({ x: this.cw / 2, y: this.ch / 2 }) : null;
    const zoom = this.sized ? this.scale / this.fitScale : 1;
    this.cw = cw;
    this.ch = ch;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cw * this.dpr);
    this.canvas.height = Math.round(ch * this.dpr);
    this.fitScale = Math.min(cw / this.p.w, ch / this.p.h) * 0.96;
    this.maxScale = Math.max(this.fitScale * 2, TARGET / this.narrowest);
    this.scale = this.clampScale(this.fitScale * zoom);
    if (center) {
      this.ox = cw / 2 - center.x * this.scale;
      this.oy = ch / 2 - center.y * this.scale;
    } else {
      this.ox = (cw - this.p.w * this.scale) / 2;
      this.oy = (ch - this.p.h * this.scale) / 2;
    }
    this.sized = true;
    this.clamp();
    this.draw();
  }

  fit() {
    this.goTo({ scale: this.fitScale, ox: (this.cw - this.p.w * this.fitScale) / 2, oy: (this.ch - this.p.h * this.fitScale) / 2 });
  }

  /** a different color is chosen: its unpainted spots glow */
  select(color: number) {
    if (color === this.selected) return;
    this.selected = color;
    paint(this.img, this.p, this.filled, color, this.pale);
    this.bctx.putImageData(this.img, 0, 0);
    this.schedule();
  }

  /** zooms to a spot and rings it */
  show(id: number) {
    const r = this.p.regions[id];
    if (!r) return;
    const need = this.clampScale(Math.max(this.scale, 24 / Math.max(r.radius, 0.5)));
    const [x, y] = r.labelPoint;
    const to = this.clamped({ scale: need, ox: this.cw / 2 - (x + 0.5) * need, oy: this.ch / 2 - (y + 0.5) * need });
    this.goTo(to);
    this.ring = { id, until: performance.now() + 1800 };
    this.schedule();
  }

  /** where a spot's number sits, in page coordinates */
  point(id: number): Pt {
    const r = this.p.regions[id], box = this.canvas.getBoundingClientRect();
    return { x: box.left + this.ox + (r.labelPoint[0] + 0.5) * this.scale, y: box.top + this.oy + (r.labelPoint[1] + 0.5) * this.scale };
  }

  /** a spot was painted from outside the board (a reload, say): redraw just it */
  refresh(id: number) {
    const r = this.p.regions[id];
    paint(this.img, this.p, this.filled, this.selected, this.pale, r.box, id);
    this.bctx.putImageData(this.img, 0, 0, r.box[0], r.box[1], r.box[2] - r.box[0], r.box[3] - r.box[1]);
    this.schedule();
  }

  // ------------------------------------------------------------------ view
  private clampScale = (s: number) => Math.min(this.maxScale, Math.max(this.fitScale, s));
  private toPuzzle = (pt: Pt): Pt => ({ x: (pt.x - this.ox) / this.scale, y: (pt.y - this.oy) / this.scale });

  /** the middle of the screen always stays on the picture, so every corner can be brought to the middle */
  private clamped(v: View): View {
    const out = { ...v };
    const w = this.p.w * v.scale, h = this.p.h * v.scale;
    if (w <= this.cw) out.ox = (this.cw - w) / 2;
    else out.ox = Math.min(this.cw / 2, Math.max(this.cw / 2 - w, v.ox));
    if (h <= this.ch) out.oy = (this.ch - h) / 2;
    else out.oy = Math.min(this.ch / 2, Math.max(this.ch / 2 - h, v.oy));
    return out;
  }
  private clamp() {
    const v = this.clamped({ scale: this.scale, ox: this.ox, oy: this.oy });
    this.ox = v.ox;
    this.oy = v.oy;
  }
  private zoomAt(pt: Pt, scale: number) {
    const at = this.toPuzzle(pt);
    this.scale = this.clampScale(scale);
    this.ox = pt.x - at.x * this.scale;
    this.oy = pt.y - at.y * this.scale;
    this.clamp();
    this.changed();
  }
  private goTo(to: View) {
    this.anim = this.reduced ? null : { from: { scale: this.scale, ox: this.ox, oy: this.oy }, to, t0: performance.now(), ms: 380 };
    if (!this.anim) Object.assign(this, to);
    this.changed();
  }
  private changed() {
    this.schedule();
    this.hooks.moved();
  }

  // ------------------------------------------------------------------ input
  private local(e: PointerEvent | WheelEvent): Pt {
    const box = this.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }
  private spotAt(pt: Pt) {
    const q = this.toPuzzle(pt);
    return regionAt(this.p, q.x, q.y);
  }
  private paintable = (id: number) => id >= 0 && !this.filled[id] && this.p.regions[id].color === this.selected;

  private fill(id: number) {
    this.filled[id] = 1;
    this.lastTap = "filled";
    this.refresh(id);
    this.hooks.filled(id);
  }

  private down(e: PointerEvent) {
    if (e.button > 0) return;
    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer the browser does not know about, as in a test; it still works uncaptured */
    }
    const pt = this.local(e);
    this.pointers.set(e.pointerId, pt);
    this.anim = null;
    if (this.pointers.size === 1) {
      this.start = this.last = pt;
      const id = this.spotAt(pt);
      this.tapAt = id;
      this.mode = this.paintable(id) ? "ready" : "maybe";
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.mode = "pinch";
      this.pinch0 = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, scale: this.scale, ox: this.ox, oy: this.oy };
    }
  }

  private move(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    const pt = this.local(e);
    this.pointers.set(e.pointerId, pt);
    if (this.mode === "pinch" && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const p0 = this.pinch0, s = this.clampScale((p0.scale * d) / p0.d);
      // the picture point that was under the fingers' middle stays under it
      this.scale = s;
      this.ox = mx - ((p0.mx - p0.ox) / p0.scale) * s;
      this.oy = my - ((p0.my - p0.oy) / p0.scale) * s;
      this.clamp();
      this.changed();
      return;
    }
    if (this.mode === "ready" && Math.hypot(pt.x - this.start.x, pt.y - this.start.y) > 3) {
      this.mode = "paint";
      if (this.paintable(this.tapAt)) this.fill(this.tapAt);
      this.last = this.start;
    }
    if (this.mode === "paint") {
      // walk the line in small steps so a quick drag never jumps over a spot
      const dx = pt.x - this.last.x, dy = pt.y - this.last.y;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(2, this.scale / 2)));
      for (let i = 1; i <= steps; i++) {
        const id = this.spotAt({ x: this.last.x + (dx * i) / steps, y: this.last.y + (dy * i) / steps });
        if (this.paintable(id)) this.fill(id);
      }
      this.last = pt;
      return;
    }
    if (this.mode === "maybe" && Math.hypot(pt.x - this.start.x, pt.y - this.start.y) > SLOP) {
      this.mode = "pan";
      this.last = this.start;
    }
    if (this.mode === "pan") {
      this.ox += pt.x - this.last.x;
      this.oy += pt.y - this.last.y;
      this.last = pt;
      this.clamp();
      this.changed();
    }
  }

  private up(e: PointerEvent, cancelled = false) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.mode === "ready" && this.pointers.size === 0 && !cancelled && this.paintable(this.tapAt)) this.fill(this.tapAt);
    if (this.mode === "maybe" && this.pointers.size === 0 && !cancelled) this.tap(this.tapAt);
    if (this.mode === "pinch" && this.pointers.size === 1) {
      // the finger left behind moves the picture, it never paints by surprise
      this.mode = "pan";
      this.last = [...this.pointers.values()][0];
    }
    if (this.pointers.size === 0) this.mode = "none";
  }

  private tap(id: number) {
    if (id < 0) this.lastTap = "outside";
    else if (this.filled[id]) this.lastTap = "already";
    else if (this.p.regions[id].color !== this.selected) {
      this.lastTap = "wrong";
      this.hooks.wrong(id);
    }
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    this.anim = null;
    this.zoomAt(this.local(e), this.scale * Math.exp(-e.deltaY * unit * 0.002));
  }

  // ------------------------------------------------------------------ drawing
  schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  draw() {
    const now = performance.now();
    if (this.anim) {
      const t = Math.min(1, (now - this.anim.t0) / this.anim.ms), k = 1 - (1 - t) ** 3;
      const { from, to } = this.anim;
      this.scale = from.scale + (to.scale - from.scale) * k;
      this.ox = from.ox + (to.ox - from.ox) * k;
      this.oy = from.oy + (to.oy - from.oy) * k;
      if (t >= 1) this.anim = null;
      this.hooks.moved();
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx || !this.cw) return;
    const { p, filled, scale, ox, oy } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cw, this.ch);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.base, ox, oy, p.w * scale, p.h * scale);

    const x0 = Math.max(0, Math.floor(-ox / scale)), x1 = Math.min(p.w, Math.ceil((this.cw - ox) / scale));
    const y0 = Math.max(0, Math.floor(-oy / scale)), y1 = Math.min(p.h, Math.ceil((this.ch - oy) / scale));

    // outlines between spots, but only once they are far enough apart to read, and never between two
    // painted spots, so the finished parts look clean
    if (scale >= (p.style === "squares" ? 7 : 1.8)) {
      const { regionOf, w } = p;
      ctx.beginPath();
      const line = (ax: number, ay: number, bx: number, by: number) => {
        ctx.moveTo(ox + ax * scale, oy + ay * scale);
        ctx.lineTo(ox + bx * scale, oy + by * scale);
      };
      for (let y = Math.max(1, y0); y < Math.min(p.h, y1 + 1); y++) {
        let run = -1;
        for (let x = x0; x < x1; x++) {
          const a = regionOf[(y - 1) * w + x], b = regionOf[y * w + x];
          const edge = a !== b && !(filled[a] && filled[b]);
          if (edge && run < 0) run = x;
          else if (!edge && run >= 0) { line(run, y, x, y); run = -1; }
        }
        if (run >= 0) line(run, y, x1, y);
      }
      for (let x = Math.max(1, x0); x < Math.min(p.w, x1 + 1); x++) {
        let run = -1;
        for (let y = y0; y < y1; y++) {
          const a = regionOf[y * w + x - 1], b = regionOf[y * w + x];
          const edge = a !== b && !(filled[a] && filled[b]);
          if (edge && run < 0) run = y;
          else if (!edge && run >= 0) { line(x, run, x, y); run = -1; }
        }
        if (run >= 0) line(x, run, x, y1);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(58, 51, 80, 0.5)";
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(58, 51, 80, 0.35)";
    ctx.strokeRect(ox - 1, oy - 1, p.w * scale + 2, p.h * scale + 2);

    // numbers, only where they can be read
    const need = READABLE / scale;
    if (this.widest >= need) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let font = 0;
      for (const r of p.regions) {
        if (filled[r.id] || r.radius < need) continue;
        const [lx, ly] = r.labelPoint;
        if (lx < x0 - 1 || lx > x1 || ly < y0 - 1 || ly > y1) continue;
        const size = Math.max(10, Math.min(34, Math.round(r.radius * scale * 1.1)));
        if (size !== font) {
          font = size;
          ctx.font = `700 ${size}px ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif`;
        }
        ctx.fillStyle = r.color === this.selected ? "#1b2370" : "#5b556e";
        ctx.fillText(String(r.color + 1), ox + (lx + 0.5) * scale, oy + (ly + 0.5) * scale);
      }
    }

    // the ring round a spot "find one" picked
    if (this.ring) {
      const r = p.regions[this.ring.id];
      if (now > this.ring.until || filled[r.id]) this.ring = null;
      else {
        const pulse = this.reduced ? 0 : Math.sin(now / 160) * 4;
        const [lx, ly] = r.labelPoint;
        ctx.beginPath();
        ctx.arc(ox + (lx + 0.5) * scale, oy + (ly + 0.5) * scale, Math.max(26, r.radius * scale * 1.6) + pulse, 0, Math.PI * 2);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(255, 122, 89, 0.9)";
        ctx.stroke();
      }
    }
    if (this.anim || this.ring) this.schedule();
  }
}
