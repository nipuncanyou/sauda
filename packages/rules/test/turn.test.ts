import { DECK } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/index.js';
import { act, cash, prop, rejects, run, T0, table, types } from './helper.js';

const nine = [cash(1), cash(1, 2), cash(1, 3), cash(2), cash(2, 2), cash(3), cash(4), cash(5), cash(10)];

describe('drawing', () => {
  it('takes two from the top', () => {
    const s = run(table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw', draw: [cash(5), cash(4)] }), { type: 'draw', seat: 0 });
    expect(s.players[0]!.hand).toEqual([cash(1), cash(5), cash(4)]);
    expect(s).toMatchObject({ phase: 'action', turn: { drawn: true } });
    expect(s.last).toMatchObject([{ type: 'drew', seat: 0, count: 2, cards: [cash(5), cash(4)] }]);
  });

  it('takes five with an empty hand', () => {
    const s = run(table({ seats: [{}, {}], phase: 'awaitDraw' }), { type: 'draw', seat: 0 });
    expect(s.players[0]!.hand).toHaveLength(5);
  });

  it('reshuffles the discard pile in the middle of a draw', () => {
    const start = table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw', draw: [cash(10)], restTo: 'discard' });
    const s = run(start, { type: 'draw', seat: 0 });
    expect(types(s.last)).toEqual(['reshuffled', 'drew']);
    expect(s.last[0]).toMatchObject({ count: 104 });
    expect(s.players[0]!.hand.slice(0, 2)).toEqual([cash(1), cash(10)]);
    expect(s.players[0]!.hand).toHaveLength(3);
    expect(s.discard).toEqual([]);
    expect(s.drawPile).toHaveLength(103);
    expect(s.drawPile).not.toEqual(start.discard.filter((id) => s.drawPile.includes(id)));
    expect(s.rng).not.toBe(start.rng);
  });

  it('does not reshuffle when the pile just covers the draw', () => {
    const s = run(table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw', draw: [cash(10), cash(5)], restTo: 'discard' }), { type: 'draw', seat: 0 });
    expect(types(s.last)).toEqual(['drew']);
    expect(s.drawPile).toEqual([]);
  });

  it('draws what there is when both piles run out', () => {
    // Everything sits in seat 1's bank and sets except one card.
    const s0 = table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw' });
    const money = DECK.filter((c) => !['property', 'wild'].includes(c.kind) && c.id !== cash(1) && c.id !== cash(10)).map((c) => c.id);
    const sets = new Map<string, string[]>();
    for (const c of DECK) {
      if (c.kind === 'property') sets.set(c.group, [...(sets.get(c.group) ?? []), c.id]);
    }
    const wilds = DECK.filter((c) => c.kind === 'wild').map((c) => c.id);
    const packed = {
      ...s0,
      config: { ...s0.config, setsToWin: 5, winCheck: 'ownTurnOnly' as const },
      nextSetId: 99,
      drawPile: [cash(10)],
      players: s0.players.map((p, i) => i === 0 ? { ...p, hand: [cash(1)] } : {
        ...p, bank: money, sets: [...sets].map(([group, cards], n) => ({ id: `s${n + 1}`, group: group as 'mitti', cards, house: null, hotel: null })),
      }),
    };
    // The wilds have nowhere tidy to go; this state is only used to run the piles dry.
    packed.players[1]!.bank = [...money, ...wilds];
    const r = applyAction(packed, { type: 'draw', seat: 0 }, { now: T0 });
    expect(r.ok && r.state.players[0]!.hand).toEqual([cash(1), cash(10)]);
    expect(r.ok && r.events).toMatchObject([{ type: 'drew', count: 1 }]);
  });
});

describe('ending a turn', () => {
  it('passes to the next seat and wraps round', () => {
    const s = run(table({ seats: [{}, {}, {}], turn: 2 }), [{ type: 'endTurn', seat: 2 }, T0 + 5]);
    expect(s).toMatchObject({ phase: 'awaitDraw', turn: { seat: 0, number: 2, playsUsed: 0, drawn: false, startedAt: T0 + 5, deadline: T0 + 45_005 } });
    expect(s.last).toMatchObject([{ type: 'turnEnded', reason: 'ended' }, { type: 'turnStarted', seat: 0, turn: 2 }]);
  });

  it('gives an away player their turn like anyone else', () => {
    const s = run(table({ seats: [{}, { awaySince: 0 }, {}] }), { type: 'endTurn', seat: 0 });
    expect(s.turn.seat).toBe(1);
  });

  it('asks for a discard above seven and takes exactly the extra cards', () => {
    const s = run(table({ seats: [{ hand: nine }, {}] }), { type: 'endTurn', seat: 0 });
    expect(s).toMatchObject({ phase: 'discard', turn: { seat: 0 } });
    rejects(s, { type: 'discard', seat: 0, cards: [cash(1)] }, 'wrongDiscardCount');
    rejects(s, { type: 'discard', seat: 0, cards: [cash(1), cash(2), cash(3)] }, 'wrongDiscardCount');
    rejects(s, { type: 'discard', seat: 0, cards: [cash(1), cash(1)] }, 'duplicateCard');
    rejects(s, { type: 'discard', seat: 0, cards: [cash(1), cash(5, 2)] }, 'cardNotInHand');
    rejects(s, { type: 'bank', seat: 0, card: cash(1) }, 'wrongPhase');
    const t = run(s, { type: 'discard', seat: 0, cards: [cash(10), cash(5)] });
    expect(t.discard).toEqual([cash(10), cash(5)]);
    expect(types(t.last)).toEqual(['discarded', 'turnEnded', 'turnStarted']);
    expect(t.last[0]).toMatchObject({ auto: false });
    expect(t.turn.seat).toBe(1);
  });
});

describe('who may act, and when', () => {
  const s = table({ seats: [{ hand: [cash(1)] }, { hand: [cash(2)] }] });
  const before = table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw' });

  it('only the active player', () => {
    rejects(s, { type: 'bank', seat: 1, card: cash(2) }, 'notYourTurn');
    rejects(s, { type: 'endTurn', seat: 4 }, 'notYourTurn');
  });

  it('only draw before drawing, and only once', () => {
    rejects(before, { type: 'bank', seat: 0, card: cash(1) }, 'wrongPhase');
    rejects(before, { type: 'endTurn', seat: 0 }, 'wrongPhase');
    rejects(before, { type: 'extend', seat: 0 }, 'wrongPhase');
    rejects(before, { type: 'moveWild', seat: 0, card: 'wild-any-01', group: 'laal' }, 'wrongPhase');
    rejects(s, { type: 'draw', seat: 0 }, 'wrongPhase');
    rejects(s, { type: 'discard', seat: 0, cards: [cash(1)] }, 'wrongPhase');
  });

  it('answers need something to answer', () => {
    rejects(s, { type: 'accept', seat: 1, against: 0 }, 'notAwaitingYou');
    rejects(s, { type: 'pay', seat: 1, cards: [] }, 'notAwaitingYou');
    rejects(s, { type: 'accept', seat: 0, against: 1 }, 'wrongPhase');
    rejects(s, { type: 'nahi', seat: 0, against: 1, card: act('nahi') }, 'wrongPhase');
  });

  it('three plays, whatever the fourth is', () => {
    const full = table({ seats: [{ hand: [cash(1), prop('goa')] }, {}], playsUsed: 3 });
    rejects(full, { type: 'bank', seat: 0, card: cash(1) }, 'noPlaysLeft');
    rejects(full, { type: 'layProperty', seat: 0, card: 'nonsense', group: 'laal' }, 'noPlaysLeft');
    const s2 = run(table({ seats: [{ hand: nine }, {}] }),
      { type: 'bank', seat: 0, card: cash(1) }, { type: 'bank', seat: 0, card: cash(2) }, { type: 'bank', seat: 0, card: cash(3) });
    expect(s2.turn.playsUsed).toBe(3);
    expect(s2.phase).toBe('action');
  });
});
