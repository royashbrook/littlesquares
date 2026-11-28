// the shapes every part of the game agrees on. the engine has no dom: a picture comes in as plain
// rgba numbers and goes out as plain numbers, so the same input always makes the same puzzle.

export type RGB = [number, number, number];

/** rgba bytes, row by row, four per pixel */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export type Style = "squares" | "shapes";

export interface Region {
  id: number;
  /** palette index */
  color: number;
  area: number;
  /** the pixel farthest from the region's edge: where its number goes */
  labelPoint: [number, number];
  /** how far that pixel is from the edge, in pixels. a squares cell is 0.5 */
  radius: number;
  /** the side of the biggest square that fits inside the spot, in pixels: how wide a finger target it is */
  inner: number;
  /** bounding box, inclusive x0 y0, exclusive x1 y1 */
  box: [number, number, number, number];
}

export interface Puzzle {
  style: Style;
  w: number;
  h: number;
  palette: RGB[];
  /** palette index per pixel */
  labels: Uint8Array;
  /** region id per pixel */
  regionOf: Uint32Array;
  regions: Region[];
}

export interface MakeOptions {
  style: Style;
  /** how many colors at most, 2 to 16 */
  colors: number;
  /** 0 is a few big spots, 1 is close to one spot per pixel. picture size and detail are one control */
  detail: number;
}

/** what a detail value means in pixels. built-in pictures set these directly */
export interface Grid {
  /** squares: cells across. shapes: working pixels across */
  across: number;
  /** shapes only: the smallest spot, in working pixels */
  minArea: number;
  /** shapes only: the smallest spot's inner width, as a chamfer distance (3 is one pixel; 6 holds a 3x3 block) */
  minDepth: number;
  /** shapes only: smoothing passes before spots are found */
  smooth: number;
}
