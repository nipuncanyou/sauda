import type { StateView } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { meantFor } from '../src/table/remote.js';
import { simulate } from './sim.js';

/** A steal aimed at seat 0 by seat 1, then whatever `also` changes. */
function asked(also: { card?: string; turn?: number; nahis?: number } = {}): StateView {
  const base = [...simulate('meant', 2)][0]!.view;
  return {
    ...base, turn: { ...base.turn, number: also.turn ?? 4, seat: 1 }, phase: 'reaction',
    pending: { source: 1, cards: [also.card ?? 'act-kabza-01'], targets: [{ seat: 0, status: 'deciding', nahis: also.nahis ?? 0 }] },
  } as unknown as StateView;
}
const accept = { type: 'accept', seat: 0, against: 1 } as const;

describe('a move held up by a bad line', () => {
  it('still stands while the same card waits for the same answer', () => {
    expect(meantFor(asked(), accept)).toBe(meantFor(asked(), accept));
  });
  it('is dropped once another card is asking, the same card asks again, or the turn has passed', () => {
    const was = meantFor(asked(), accept);
    expect(meantFor(asked({ card: 'act-kabza-02' }), accept)).not.toBe(was);
    expect(meantFor(asked({ nahis: 2 }), accept)).not.toBe(was);
    expect(meantFor(asked({ turn: 5 }), accept)).not.toBe(was);
  });
  it('never ends a later turn', () => {
    const end = { type: 'endTurn', seat: 0 } as const;
    const view = [...simulate('meant', 2)][0]!.view;
    expect(meantFor({ ...view, turn: { ...view.turn, number: 6 } }, end)).not.toBe(meantFor({ ...view, turn: { ...view.turn, number: 4 } }, end));
  });
});
