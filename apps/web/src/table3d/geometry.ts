import { BufferAttribute, BufferGeometry, LatheGeometry, Vector2, type InstancedBufferAttribute } from 'three';
import { ASPECT } from './layout.ts';

/**
 * One card: width 1, height 88/63, thickness 1 (scaled per instance). Rounded corners, a bevelled rim, and enough
 * segments to bend. `part` is 0 on the front, 1 on the back, 2 on the rim.
 */
export function cardGeometry(nx = 6, ny = 8, corner = 4): BufferGeometry {
  const W = 0.5, H = ASPECT / 2, R = 0.0476, bev = 0.0042;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], idx: number[] = [];
  const xs = [-W + R, ...Array.from({ length: nx - 1 }, (_, i) => -W + R + ((i + 1) / nx) * (2 * (W - R))), W - R];
  const ys = [-H + R, ...Array.from({ length: ny - 1 }, (_, i) => -H + R + ((i + 1) / ny) * (2 * (H - R))), H - R];
  const vert = (x: number, y: number, z: number, n: [number, number, number], p: number) => {
    pos.push(x, y, z); nor.push(...n); part.push(p); uv.push(p === 1 ? 0.5 - x : x + 0.5, 0.5 + y / ASPECT); return pos.length / 3 - 1;
  };
  // The outline, counter-clockwise, inset by d.
  const outline = (d: number) => {
    const p: [number, number, number, number][] = []; const r = R - d;
    const arc = (cx: number, cy: number, a0: number) => { for (let i = 0; i <= corner; i++) { const a = a0 + (i / corner) * Math.PI / 2; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]); } };
    arc(W - R, -H + R, -Math.PI / 2); for (const y of ys.slice(1, -1)) p.push([W - d, y, 1, 0]);
    arc(W - R, H - R, 0); for (const x of [...xs].reverse().slice(1, -1)) p.push([x, H - d, 0, 1]);
    arc(-W + R, H - R, Math.PI / 2); for (const y of [...ys].reverse().slice(1, -1)) p.push([-W + d, y, -1, 0]);
    arc(-W + R, -H + R, Math.PI); for (const x of xs.slice(1, -1)) p.push([x, -H + d, 0, -1]);
    return p;
  };
  for (const side of [0, 1]) {
    const z = side ? -0.5 : 0.5, n: [number, number, number] = [0, 0, side ? -1 : 1];
    const tri = (a: number, b: number, c: number) => (side ? idx.push(a, c, b) : idx.push(a, b, c));
    const grid = ys.map((y) => xs.map((x) => vert(x, y, z, n, side)));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = grid[j]![i]!, b = grid[j]![i + 1]!, c = grid[j + 1]![i + 1]!, d = grid[j + 1]![i]!; tri(a, b, c); tri(a, c, d); }
    // The margin ring: each outline point joins the grid point it came from.
    const ring = outline(bev), ids = ring.map((p) => vert(p[0], p[1], z, n, side));
    const inner = (p: [number, number, number, number]) => { const cx = Math.max(-W + R, Math.min(W - R, p[0])), cy = Math.max(-H + R, Math.min(H - R, p[1])); let bi = 0, bj = 0; xs.forEach((x, i) => { if (Math.abs(x - cx) < Math.abs(xs[bi]! - cx)) bi = i; }); ys.forEach((y, j) => { if (Math.abs(y - cy) < Math.abs(ys[bj]! - cy)) bj = j; }); return grid[bj]![bi]!; };
    const ins = ring.map(inner);
    for (let i = 0; i < ring.length; i++) { const k = (i + 1) % ring.length; tri(ins[i]!, ids[i]!, ids[k]!); if (ins[i] !== ins[k]) tri(ins[i]!, ids[k]!, ins[k]!); }
  }
  const s = Math.SQRT1_2, a = outline(bev), b = outline(0);
  const r0 = a.map((p) => vert(p[0], p[1], 0.5, [p[2] * s, p[3] * s, s], 2)), r1 = b.map((p) => vert(p[0], p[1], 0.24, [p[2], p[3], 0], 2));
  const r2 = b.map((p) => vert(p[0], p[1], -0.24, [p[2], p[3], 0], 2)), r3 = a.map((p) => vert(p[0], p[1], -0.5, [p[2] * s, p[3] * s, -s], 2));
  for (const [t, u] of [[r0, r1], [r1, r2], [r2, r3]] as const) for (let i = 0; i < t.length; i++) { const k = (i + 1) % t.length; idx.push(t[i]!, u[i]!, u[k]!, t[i]!, u[k]!, t[k]!); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('part', new BufferAttribute(new Float32Array(part), 1));
  g.setIndex(idx); return g;
}

export const quadGeometry = (): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); return g;
};

/** Turned shapes: profile points are (radius, height), base first. */
const lathe = (pts: readonly (readonly [number, number])[], seg: number, sub = 3) => {
  // Catmull-Rom between points marks turned mouldings; doubled points stay sharp.
  const out: Vector2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < sub; k++) {
      const t = k / sub, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push(new Vector2(Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])));
    }
  }
  out.push(new Vector2(...pts.at(-1)!));
  const g = new LatheGeometry(out, seg); g.rotateX(Math.PI / 2); return g; // lathe turns about y; our up is z
};

/** A small temple hand bell standing on its mouth: radius 1. */
export const bellGeometry = () => lathe([
  [0.86, 0], [0.98, 0], [1.0, 0.05], [0.97, 0.13], [0.9, 0.2], [0.82, 0.32], [0.74, 0.55], [0.69, 0.82], [0.62, 1.05], [0.46, 1.22], [0.26, 1.3], [0.15, 1.34],
  [0.13, 1.4], [0.24, 1.46], [0.24, 1.52], [0.12, 1.58], [0.1, 1.68], [0.17, 1.84], [0.21, 2.0], [0.17, 2.16], [0.1, 2.28], [0.12, 2.34], [0.19, 2.42], [0.17, 2.53], [0.07, 2.62], [0, 2.63],
], 48);
/** The set stamp: a brass foot under a turned walnut handle. Half-width 1. */
export const stampFootGeometry = () => { const g = lathe([[0, 0], [0.92, 0], [0.92, 0], [1, 0.06], [1, 0.2], [0.93, 0.27], [0.6, 0.34], [0.44, 0.46], [0.42, 0.56], [0, 0.56]], 40, 3); return g; };
export const stampHandleGeometry = () => lathe([[0, 0.54], [0.4, 0.54], [0.4, 0.58], [0.34, 0.75], [0.3, 0.95], [0.34, 1.2], [0.5, 1.5], [0.6, 1.8], [0.55, 2.08], [0.36, 2.28], [0, 2.34]], 32, 3);
/** A plain gaming token, not a coin of any country: raised rim, sunk field. Radius 1. */
export const coinGeometry = () => lathe([[0, -0.1], [0.97, -0.1], [0.97, -0.1], [1, -0.06], [1, 0.06], [0.97, 0.1], [0.84, 0.1], [0.84, 0.1], [0.8, 0.045], [0.78, 0.045], [0.34, 0.045], [0.3, 0.045], [0.26, 0.085], [0, 0.085]], 28, 1);

export type Attr = InstancedBufferAttribute;
