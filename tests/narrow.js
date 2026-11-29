// how wide a finger target the narrowest spot of a puzzle really is: the side of the biggest square
// that fits inside it, worked out here on its own from the spot of every pixel, so the game's own
// numbers can be checked against it
export function narrowest(p) {
  const { w, h, regionOf } = p, side = new Uint16Array(w * h), best = new Map();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, r = regionOf[i];
      let k = 1;
      if (x > 0 && y > 0 && regionOf[i - 1] === r && regionOf[i - w] === r && regionOf[i - w - 1] === r)
        k = 1 + Math.min(side[i - 1], side[i - w], side[i - w - 1]);
      side[i] = k;
      if (k > (best.get(r) ?? 0)) best.set(r, k);
    }
  let min = Infinity;
  for (const k of best.values()) min = Math.min(min, k);
  return min;
}
