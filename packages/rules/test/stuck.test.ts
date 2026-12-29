import { DECK, type GameState } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { GEHRA, LAAL, MITTI, prop, run, table, types, type SeatSpec } from './helper.js';

/** Both piles empty. Spare money sits in one bank; spare properties are left out of the state. */
function dry(seats: SeatSpec[], bankSeat: number, config = {}): GameState {
  const used = new Set(seats.flatMap((s) => [...(s.hand ?? []), ...(s.bank ?? []), ...(s.sets ?? []).flatMap((x) => x.cards)]));
  const money = DECK.filter((c) => !used.has(c.id) && c.kind !== 'property' && c.kind !== 'wild').map((c) => c.id);
  const full = seats.map((s, i) => (i === bankSeat ? { ...s, bank: [...(s.bank ?? []), ...money] } : s));
  const base = table({ seats: full, config });
  return { ...base, drawPile: [], discard: [], log: [] };
}
const turn = (seat: number) => [{ type: 'draw' as const, seat }, { type: 'endTurn' as const, seat }];

describe('R15: a game that can never finish', () => {
  // These states leave some properties out of play, so they skip the card count and call the engine directly.
  const go = async (state: GameState, seats: number[]) => {
    const { applyAction } = await import('../src/index.js');
    let s = state;
    let events: string[] = [];
    for (const a of [{ type: 'endTurn' as const, seat: 0 }, ...seats.flatMap(turn)]) {
      const r = applyAction(s, a, { now: 2_000_000 });
      if (!r.ok) throw new Error(`${a.type} ${a.seat}: ${r.code}`);
      s = r.state;
      events = types(r.events);
    }
    return { s, events };
  };
  const sets = (...xs: [string, string[]][]) => xs.map(([group, cards]) => ({ group: group as 'laal', cards }));

  it('after a round without a play, the most full sets wins', async () => {
    const start = dry([{ sets: sets(['laal', LAAL]) }, { sets: sets(['gehra', GEHRA], ['mitti', MITTI]) }], 0);
    const mid = await go(start, []);
    expect(mid.s.phase).toBe('awaitDraw');
    const end = await go(start, [1]);
    expect(end.s.winner).toBe(1);
    expect(end.events).toEqual(['turnEnded', 'won']);
    expect(end.s.log.at(-1)).toMatchObject({ type: 'won', by: 'tiebreak' });
  });
  it('breaks equal sets by worth on the table', async () => {
    const start = dry([{ sets: sets(['mitti', MITTI]) }, { sets: sets(['gehra', GEHRA]) }], 0);
    expect((await go(start, [1])).s.winner).toBe(0);
    expect((await go(dry([{ sets: sets(['mitti', MITTI]) }, { sets: sets(['gehra', GEHRA]) }], 1), [1])).s.winner).toBe(1);
  });
  it('lets a last wild move win outright', () => {
    const s = run(table({ config: { setsToWin: 2 }, seats: [{ sets: sets(['gehra', GEHRA], ['laal', LAAL.slice(0, 2)], ['peela', ['wild-laal-peela-01']]) }, {}] }),
      { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'laal' });
    expect(s.last.at(-1)).toMatchObject({ type: 'won', by: 'sets' });
  });
  it('cannot be stalled by holding back a card, but any play restarts the count', async () => {
    const start = dry([{ sets: sets(['mitti', MITTI]) }, { hand: ['wild-any-01', prop('goa')] }], 0);
    expect((await go(start, [1])).s).toMatchObject({ phase: 'over', winner: 0 });
    const { applyAction } = await import('../src/index.js');
    let s = (await go(start, [])).s;
    for (const a of [turn(1)[0]!, { type: 'layProperty' as const, seat: 1, card: prop('goa'), group: 'laal' as const }, turn(1)[1]!]) {
      const r = applyAction(s, a, { now: 2_000_000 });
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    expect(s.phase).toBe('awaitDraw');
    expect(s.turn.dryTurns).toBe(0);
  });
  it('cannot be stalled by a chalo that draws itself back', async () => {
    const { applyAction } = await import('../src/index.js');
    let s: GameState = dry([{ sets: sets(['mitti', MITTI]) }, { hand: ['act-chalo-01'] }], 0);
    for (const a of [{ type: 'endTurn' as const, seat: 0 }, turn(1)[0]!, { type: 'chalo' as const, seat: 1, card: 'act-chalo-01' }, turn(1)[1]!]) {
      const r = applyAction(s, a, { now: 2_000_000 });
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    expect(s.players[1]!.hand).toEqual(['act-chalo-01']);
    expect(s).toMatchObject({ phase: 'over', winner: 0, turn: { dryTurns: 2 } });
  });
  it('counts a chalo that also drew another card as a play', async () => {
    const { applyAction } = await import('../src/index.js');
    const base = dry([{ sets: sets(['mitti', MITTI]) }, { hand: ['act-chalo-01'] }], 0);
    let s: GameState = { ...base, drawPile: [prop('goa'), prop('koc'), prop('jai')] };
    for (const a of [{ type: 'endTurn' as const, seat: 0 }, turn(1)[0]!, { type: 'chalo' as const, seat: 1, card: 'act-chalo-01' }, turn(1)[1]!]) {
      const r = applyAction(s, a, { now: 2_000_000 });
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    expect([...s.players[1]!.hand].sort()).toEqual(['act-chalo-01', prop('goa'), prop('jai'), prop('koc')].sort());
    expect(s).toMatchObject({ phase: 'awaitDraw', drawPile: [], discard: [], turn: { dryTurns: 0 } });
  });
  it('plays on for ever when the flag is off', async () => {
    const start = dry([{ sets: sets(['mitti', MITTI]) }, {}], 0, { stuckGame: 'none' });
    expect((await go(start, [1, 0, 1, 0, 1])).s.phase).toBe('awaitDraw');
  });
  it('never fires while a card could still be drawn', async () => {
    const start = { ...dry([{ sets: sets(['mitti', MITTI]) }, {}], 0), discard: [prop('goa')] };
    // The turn before the draw does not count; the round starts once the last card has left the pile.
    expect((await go(start, [])).s.turn.dryTurns).toBe(0);
    expect((await go(start, [1])).s).toMatchObject({ phase: 'awaitDraw', turn: { dryTurns: 1 } });
    expect((await go(start, [1, 0])).s.phase).toBe('over');
  });
});
