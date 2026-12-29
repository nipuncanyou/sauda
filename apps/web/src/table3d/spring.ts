/** One damped spring. Everything on the table that moves is one of these; there are no keyframes. */
export class Spring {
  v = 0;
  constructor(public x: number, public to: number, public k = 320, public c = 28) {}
  step(dt: number) { this.v += (this.k * (this.to - this.x) - this.c * this.v) * dt; this.x += this.v * dt; }
  set(x: number) { this.x = this.to = x; this.v = 0; }
  tune(k: number, c: number) { this.k = k; this.c = c; return this; }
  still(eps: number) { return Math.abs(this.x - this.to) < eps && Math.abs(this.v) < eps * 24; }
  /** Ends exactly on the target. */
  snap(eps: number) { if (!this.still(eps)) return false; this.x = this.to; this.v = 0; return true; }
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** 0 to 1, the same for the same input. Math.random is banned in this repository. */
export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const hashKey = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 65521; return h; };
/** Smooth value noise, -1 to 1. */
export const noise = (t: number, seed = 0) => {
  const i = Math.floor(t), f = smooth(t - i);
  return (hash(i, seed) * (1 - f) + hash(i + 1, seed) * f) * 2 - 1;
};
