/** Four 32-bit words. Also the seed function and the state hash, so it must be stable for ever. */
export function hash128(text: string): [number, number, number, number] {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  return [a >>> 0, (b ^ a) >>> 0, (c ^ a) >>> 0, (d ^ a) >>> 0];
}

export const toHex = (words: readonly number[]): string =>
  words.map((w) => (w >>> 0).toString(16).padStart(8, '0')).join('');

const rotl = (x: number, k: number) => (x << k) | (x >>> (32 - k));

/** xoshiro128**, saved as 32 hex digits. */
export class Rng {
  private constructor(private a: number, private b: number, private c: number, private d: number) {}

  static fromSeed(seed: string): Rng {
    const [a, b, c, d] = hash128(seed);
    return new Rng(a, b, c, d | 1); // the all-zero state would never leave zero
  }

  static load(saved: string): Rng {
    const word = (i: number) => parseInt(saved.slice(i * 8, i * 8 + 8), 16) | 0;
    return new Rng(word(0), word(1), word(2), word(3));
  }

  save(): string {
    return toHex([this.a, this.b, this.c, this.d]);
  }

  next(): number {
    const out = Math.imul(rotl(Math.imul(this.b, 5), 7), 9) >>> 0;
    const t = this.b << 9;
    this.c ^= this.a;
    this.d ^= this.b;
    this.b ^= this.c;
    this.a ^= this.d;
    this.c ^= t;
    this.d = rotl(this.d, 11);
    return out;
  }

  /** Whole number in [0, n). Values past the last full multiple of n are thrown away, so there is no bias. */
  below(n: number): number {
    const limit = 2 ** 32 - (2 ** 32 % n);
    let x = this.next();
    while (x >= limit) x = this.next();
    return x % n;
  }

  /** Fisher-Yates, in place. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      const held = items[i] as T;
      items[i] = items[j] as T;
      items[j] = held;
    }
    return items;
  }
}
