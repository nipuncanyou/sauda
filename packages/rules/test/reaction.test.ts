import { describe, expect, it } from 'vitest';
import { act, cash, prop, rejects, run, setsOf, T0, table, types } from './helper.js';

const nahi = (seat: number, against: number, copy = 1) => ({ type: 'nahi', seat, against, card: act('nahi', copy) }) as const;
const accept = (seat: number, against: number) => ({ type: 'accept', seat, against }) as const;
const goa = { group: 'laal' as const, cards: [prop('goa')] };

const chori = (mine: string[], theirs: string[]) =>
  run(table({ seats: [{ hand: [act('chori'), ...mine] }, { hand: theirs, sets: [goa] }] }),
    { type: 'chori', seat: 0, card: act('chori'), target: 1, take: prop('goa') });

describe('nahi', () => {
  it('cancels the card, which still costs its play', () => {
    const open = chori([], [act('nahi')]);
    const said = run(open, [nahi(1, 0), T0 + 2000]);
    expect(said).toMatchObject({ phase: 'reaction', discard: [act('chori'), act('nahi')], pending: { targets: [{ status: 'countered', nahis: 1, deadline: T0 + 14_000 }] } });
    const s = run(said, accept(0, 1));
    expect(s).toMatchObject({ phase: 'action', pending: null, turn: { playsUsed: 1 } });
    expect(setsOf(s, 1)).toEqual([`laal ${prop('goa')}`]);
    expect(s.last).toMatchObject([{ type: 'cancelled', seat: 1, by: 0 }]);
  });

  it('can be answered with another, and the last one decides', () => {
    const two = run(chori([act('nahi', 2)], [act('nahi'), act('nahi', 3)]), nahi(1, 0), nahi(0, 1, 2));
    expect(two.pending!.targets[0]).toMatchObject({ status: 'deciding', nahis: 2 });
    expect(setsOf(run(two, accept(1, 0)), 0)).toEqual([`laal ${prop('goa')}`]);
    const three = run(two, nahi(1, 0, 3));
    expect(three.pending!.targets[0]).toMatchObject({ status: 'countered', nahis: 3 });
    expect(setsOf(run(three, accept(0, 1)), 0)).toEqual([]);
  });

  it('may only be played by whoever is being asked, about that card, holding it', () => {
    const open = chori([act('nahi')], [act('nahi', 2), cash(1)]);
    rejects(open, nahi(0, 1), 'notAwaitingYou');
    rejects(open, nahi(1, 2, 2), 'notAwaitingYou');
    rejects(open, accept(1, 1), 'notAwaitingYou');
    rejects(open, nahi(1, 0, 3), 'cardNotInHand');
    rejects(open, { ...nahi(1, 0), card: cash(1) }, 'wrongCard');
    rejects(open, { type: 'pay', seat: 1, cards: [] }, 'wrongPhase');
    rejects(open, { type: 'bank', seat: 0, card: act('nahi') }, 'wrongPhase');
    rejects(open, { type: 'bank', seat: 1, card: cash(1) }, 'notYourTurn');
    rejects(run(open, nahi(1, 0, 2)), accept(1, 0), 'notAwaitingYou');
  });

  it('asks a player who holds none, so the wait gives nothing away', () => {
    expect(chori([], [])).toMatchObject({ phase: 'reaction', pending: { targets: [{ status: 'deciding' }] } });
  });

  it('no other card can stand in for it', () => {
    rejects(chori([], ['rent-any-01']), { type: 'nahi', seat: 1, against: 0, card: 'rent-any-01' }, 'wrongCard');
  });
});

describe('a charge on several players', () => {
  const start = () => run(table({ seats: [
    { hand: ['rent-laal-peela-01', act('doGuna'), act('nahi', 3)], sets: [goa] },
    { hand: [act('nahi')], bank: [cash(10)] }, { hand: [act('nahi', 2)], bank: [cash(5)] }, { bank: [cash(5, 2)] },
  ] }), { type: 'rent', seat: 0, card: 'rent-laal-peela-01', group: 'laal', doubles: [act('doGuna')], target: null });

  it('each answers alone, and the source answers each nahi by name', () => {
    const both = run(start(), nahi(1, 0), nahi(2, 0, 2));
    rejects(both, accept(0, 3), 'notAwaitingYou');
    const s = run(both, nahi(0, 2, 3), accept(0, 1), accept(2, 0));
    expect(s.phase).toBe('reaction');
    const t = run(s, accept(3, 0));
    expect(t.pending!.targets.map((x) => x.status)).toEqual(['cancelled', 'paying', 'paying']);
    expect(t.pending!.targets[1]!.due).toBe(4);
  });

  it('R12: a nahi cancels the rent and its doubles together', () => {
    const s = run(start(), nahi(1, 0), nahi(2, 0, 2), accept(0, 1), accept(0, 2), accept(3, 0), { type: 'pay', seat: 3, cards: [cash(5, 2)] });
    expect(s.players[1]!.bank).toEqual([cash(10)]);
    expect(s).toMatchObject({ phase: 'action', turn: { playsUsed: 2 } });
  });

  it('ends at once when everyone cancels', () => {
    const s = run(table({ seats: [{ hand: [act('shagun')] }, { hand: [act('nahi')], bank: [cash(2)] }] }),
      { type: 'shagun', seat: 0, card: act('shagun') }, nahi(1, 0), accept(0, 1));
    expect(s).toMatchObject({ phase: 'action', pending: null });
    expect(types(s.last)).toEqual(['cancelled']);
  });
});
