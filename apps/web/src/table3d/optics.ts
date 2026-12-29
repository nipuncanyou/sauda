/**
 * The camera is a shift-lens camera: it sits in front of the table and above it, like a person at a table,
 * but its film stays parallel to the wood. So the table plane maps to CSS pixels exactly, one unit to one pixel,
 * while anything with height still shows its near side and its reflection. World: x right, y away from you, z up.
 */
export interface Optics {
  width: number; height: number;
  /** Eye height above the wood and distance in front of the screen centre, in px. */
  D: number; S: number;
}

export const makeOptics = (width: number, height: number): Optics => {
  const D = Math.max(width, height * 1.1) * 1.5 + 900;
  return { width, height, D, S: D * 0.56 };
};

/** World x, y of a point at height z that is drawn at screen pixel (sx, sy). */
export const unproject = (o: Optics, sx: number, sy: number, z: number): [number, number] => {
  const gx = sx - o.width / 2, gy = o.height / 2 - sy, k = z / o.D;
  return [gx - gx * k, gy + (-o.S - gy) * k];
};
export const project = (o: Optics, x: number, y: number, z: number): [number, number] => {
  const k = o.D / (o.D - z);
  return [x * k + o.width / 2, o.height / 2 - (-o.S + (y + o.S) * k)];
};
/** World size that shows as one pixel at height z. */
export const scaleAt = (o: Optics, z: number) => (o.D - z) / o.D;
