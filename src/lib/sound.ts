// our own little synth. nothing is loaded and nothing is recorded: every sound is drawn when it is
// wanted, the audio starts on a touch, and with sound off no audio is made at all.

export type Cue = "tap" | "fill" | "wrong" | "color" | "win";

type Wave = OscillatorType;
interface Blip { at: number; wave: Wave; from: number; to?: number; length: number; level: number }

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const bell = (at: number, midi: number, level = 0.14, length = 0.4): Blip[] => [
  { at, wave: "sine", from: hz(midi), length, level },
  { at, wave: "triangle", from: hz(midi + 12), length: length * 0.5, level: level * 0.3 },
];
// a pentatonic run, so quick fills in a row always sound friendly together
const STEPS = [72, 74, 76, 79, 81, 84, 86, 88];

export function createSound(start: boolean) {
  let on = start, hidden = false, step = 0;
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  const last = new Map<Cue, number>();

  const cues: Record<Cue, () => Blip[]> = {
    tap: () => [{ at: 0, wave: "triangle", from: 640, to: 540, length: 0.06, level: 0.07 }],
    fill: () => bell(0, STEPS[step++ % STEPS.length], 0.09, 0.22),
    wrong: () => [{ at: 0, wave: "sine", from: 260, to: 200, length: 0.16, level: 0.08 }],
    color: () => [0, 4, 7, 12].flatMap((s, i) => bell(i * 0.08, 72 + s, 0.11, 0.4)),
    win: () => [0, 4, 7, 12, 7, 12, 16, 19, 24].flatMap((s, i) => bell(i * 0.12, 60 + s, 0.12, 0.7)),
  };

  function blip(b: Blip, when: number) {
    if (!ctx || !out) return;
    const end = when + b.length;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(b.level, when + Math.min(0.012, b.length / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(out);
    const wave = ctx.createOscillator();
    wave.type = b.wave;
    wave.frequency.setValueAtTime(b.from, when);
    if (b.to) wave.frequency.exponentialRampToValueAtTime(b.to, end);
    wave.connect(gain);
    wave.onended = () => gain.disconnect();
    wave.start(when);
    wave.stop(end + 0.02);
  }

  function ensure() {
    if (ctx || !on) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      ctx = new Ctor();
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -16;
      limit.ratio.value = 8;
      limit.connect(ctx.destination);
      out = ctx.createGain();
      out.connect(limit);
    } catch {
      ctx = null;
    }
  }

  return {
    /** call from a touch: the browser only lets audio start inside one */
    wake() {
      if (hidden || !on) return;
      ensure();
      if (ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
    },
    play(cue: Cue) {
      if (!on || hidden) return;
      ensure();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      if (now - (last.get(cue) ?? -1) < 0.045) return;
      last.set(cue, now);
      for (const b of cues[cue]()) blip(b, now + b.at);
    },
    set(next: boolean) {
      on = next;
      if (on) this.wake();
      else if (ctx) void ctx.suspend().catch(() => {});
    },
    setHidden(value: boolean) {
      hidden = value;
      if (ctx) void (value ? ctx.suspend() : on ? ctx.resume() : Promise.resolve()).catch(() => {});
    },
    dispose() {
      void ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
