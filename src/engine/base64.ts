// url-safe base64 with no padding, written out so the engine needs nothing from a browser
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BACK = new Int16Array(128).fill(-1);
for (let i = 0; i < A.length; i++) BACK[A.charCodeAt(i)] = i;

export function encode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63];
    if (left > 1) out += A[(n >> 6) & 63];
    if (left > 2) out += A[n & 63];
  }
  return out;
}

/** null for anything that is not exactly this encoding */
export function decode(s: string): Uint8Array | null {
  if (typeof s !== "string" || s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    let n = 0, got = 0;
    for (let j = 0; j < 4 && i + j < s.length; j++) {
      const c = s.charCodeAt(i + j), v = c < 128 ? BACK[c] : -1;
      if (v < 0) return null;
      n |= v << (18 - 6 * j);
      got++;
    }
    out[o++] = (n >> 16) & 255;
    if (got > 2) out[o++] = (n >> 8) & 255;
    if (got > 3) out[o++] = n & 255;
    // the unused low bits of a short tail must be zero, or two strings would mean one thing
    if (got === 2 && n & 0xffff) return null;
    if (got === 3 && n & 0xff) return null;
  }
  return out;
}
