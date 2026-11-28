// a made-up photo for tests: soft gradients, a few round shapes and some grain, all from a fixed
// little number generator, so every run sees the same picture
import { deflateSync } from "node:zlib";

export function photo(width = 400, height = 400, seed = 7) {
  let r = seed >>> 0;
  const rand = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296);
  // a few big shapes and many small ones, like the busy parts of a real photo
  const blobs = Array.from({ length: 70 }, (_, i) => ({
    x: rand() * width, y: rand() * height, s: (i < 8 ? 0.1 + rand() * 0.2 : 0.012 + rand() * 0.05) * width,
    c: [rand() * 255, rand() * 255, rand() * 255],
  }));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // a striped, leafy background under everything
      const wave = Math.sin(x / 9 + Math.sin(y / 23) * 3) * 40;
      let c = [90 + (120 * x) / width + wave, 140 + (80 * y) / height - wave, 210 - (120 * y) / height];
      for (const b of blobs) {
        const d = Math.hypot(x - b.x, y - b.y) / b.s;
        if (d < 1) c = b.c.map((v, i) => v * (1 - d * 0.35) + c[i] * d * 0.35);
      }
      const grain = (rand() - 0.5) * 24;
      const o = (y * width + x) * 4;
      for (let i = 0; i < 3; i++) data[o + i] = Math.max(0, Math.min(255, Math.round(c[i] + grain)));
      data[o + 3] = 255;
    }
  return { width, height, data };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, body) => {
  const len = Buffer.alloc(4), sum = Buffer.alloc(4), head = Buffer.from(type, "latin1");
  len.writeUInt32BE(body.length);
  sum.writeUInt32BE(crc(Buffer.concat([head, body])));
  return Buffer.concat([len, head, body, sum]);
};

/** an rgba raster as png file bytes, for handing to a real file input */
export function png({ width, height, data }) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
