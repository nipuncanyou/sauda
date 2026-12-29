import type { Beat } from './types.js';

/** Seconds. `lands` is when the first card touches down; the sound is played against it. */
export interface Timing { move: number; gap: number; lands: number; total: number }

export function timingOf(b: Pick<Beat, 'kind' | 'cards' | 'hold'>, less: boolean): Timing {
  const t = shape(b, less);
  return { ...t, total: t.total + (b.hold ?? 0) };
}

function shape(b: Pick<Beat, 'kind' | 'cards'>, less: boolean): Timing {
  const n = Math.max(1, b.cards.length);
  const t = (move: number, gap: number, hold: number): Timing => ({ move, gap, lands: move, total: move + gap * (n - 1) + hold });
  if (less) return { move: 0.12, gap: 0, lands: 0, total: b.kind === 'turn' ? 0.12 : b.kind === 'win' ? 0.9 : 0.5 };
  switch (b.kind) {
    case 'deal': return t(0.42, Math.min(0.09, 2.6 / n), 0.15);
    case 'draw': return t(0.42, 0.09, 0.05);
    case 'play': return b.cards.length ? t(0.5, Math.min(0.09, 0.4 / n), 0.32) : t(0, 0, 0.3);
    // Small payments quick, large ones counted out.
    case 'pay': return t(0.45, Math.min(0.14, 1.1 / n), 0.3);
    case 'steal':
    case 'swap': return t(0.6, Math.min(0.06, 0.3 / n), 0.45);
    case 'nahi': return t(0.24, 0, 0.55);
    case 'setComplete': return { move: 0, gap: 0, lands: 0.16, total: 0.62 };
    case 'shuffle': return t(0, 0, 0.5);
    case 'turn': return t(0, 0, 0.3);
    case 'win': return { move: 0, gap: 0, lands: 0, total: 1.7 };
  }
}
