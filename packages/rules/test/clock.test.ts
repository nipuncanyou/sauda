import type { GameState } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { createGame, nextDeadline } from '../src/index.js';
import { autoDiscard } from '../src/turn.js';
import { act, cash, GEHRA, LAAL, MITTI, prop, rejects, run, setsOf, T0, table, types } from './helper.js';

const tick = { type: 'timeout' } as const;
const hand9 = [cash(10), cash(1, 2), cash(1), cash(5), cash(4), cash(3), cash(2, 2), 'wild-any-01', prop('goa')];
const chori = { type: 'chori', seat: 0, card: act('chori'), target: 1, take: prop('goa') } as const;
const seats = () => [{ hand: [act('chori'), act('nahi')] }, { hand: [act('nahi', 2)], sets: [{ group: 'laal' as const, cards: [prop('goa')] }] }];

/** The deadline is exact: nothing a millisecond before, something on it. */
function fires(s: GameState, at: number) {
  expect(nextDeadline(s)).toBe(at);
  rejects(s, tick, 'nothingExpired', at - 1);
  return run(s, [tick, at]);
}

describe('turn clock', () => {
  it('draws, plays nothing, passes on and counts it', () => {
    const s = fires(table({ seats: [{ hand: [cash(1)] }, {}], phase: 'awaitDraw' }), T0 + 45_000);
    expect(types(s.last)).toEqual(['drew', 'turnEnded', 'turnStarted']);
    expect(s.players[0]).toMatchObject({ timeouts: 1 });
    expect(s.players[0]!.hand).toHaveLength(3);
    expect(s.turn).toMatchObject({ seat: 1, deadline: T0 + 90_000 });
  });
  it('R6: discards to seven, lowest value first, then id, any-group wilds last', () => {
    for (const phase of ['action', 'discard'] as const) {
      const s = fires(table({ seats: [{ hand: hand9 }, {}], phase }), T0 + 45_000);
      expect(s.last[0]).toMatchObject({ type: 'discarded', cards: [cash(1), cash(1, 2)], auto: true });
      expect(s.last[1]).toMatchObject({ type: 'turnEnded', reason: 'timeout' });
    }
  });
  it('can be extended, only so often', () => {
    const s = run(table({ seats: [{}, {}] }), { type: 'extend', seat: 0 });
    expect(s.last).toMatchObject([{ type: 'extended', deadline: T0 + 65_000 }]);
    rejects(s, { type: 'extend', seat: 0 }, 'noExtensionsLeft');
    fires(s, T0 + 65_000);
    expect(run(s, { type: 'endTurn', seat: 0 }).turn.extensionsUsed).toBe(0);
  });
  it('stops while a card is pending and resumes with the time left', () => {
    const s = run(table({ seats: seats() }), [chori, T0 + 40_000]);
    expect(s.turn.deadline).toBeNull();
    const t = run(s, [{ type: 'accept', seat: 1, against: 0 }, T0 + 50_000]);
    expect(t.turn.deadline).toBe(T0 + 55_000);
    fires(t, T0 + 55_000);
  });
  it('has nothing left when a card is played late', () => {
    const s = run(table({ seats: seats() }), [chori, T0 + 46_000]);
    expect(s.pending!.turnMsLeft).toBe(0);
  });
});

describe('answer clocks', () => {
  it('silence accepts the card', () => {
    const s = fires(run(table({ seats: seats() }), chori), T0 + 12_000);
    expect(s.last[0]).toMatchObject({ type: 'accepted', seat: 1, auto: true });
    expect(setsOf(s, 0)).toEqual([`laal ${prop('goa')}`]);
    expect(s.turn.deadline).toBe(T0 + 57_000);
  });
  it('silence from the source accepts the nahi, in a fresh window', () => {
    const s = fires(run(table({ seats: seats() }), chori, [{ type: 'nahi', seat: 1, against: 0, card: act('nahi', 2) }, T0 + 9000]), T0 + 21_000);
    expect(types(s.last)).toEqual(['cancelled']);
  });
  it('pays for a silent payer', () => {
    const s = run(table({ seats: [{ hand: [act('vasooli')] }, { bank: [cash(10), cash(4), cash(1), cash(1, 2)] }] }),
      { type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 }, { type: 'accept', seat: 1, against: 0 });
    const t = fires(s, T0 + 45_000);
    expect(t.last).toMatchObject([{ type: 'paid', cards: [cash(1), cash(4)], auto: true }]);
    expect(t.phase).toBe('action');
  });
  it('waits for the earliest, and resolves only what has expired', () => {
    const s = run(table({ seats: [{ hand: [act('shagun'), act('nahi')] }, { hand: [act('nahi', 2)], bank: [cash(10)] }, { bank: [cash(5)] }] }),
      { type: 'shagun', seat: 0, card: act('shagun') }, [{ type: 'nahi', seat: 1, against: 0, card: act('nahi', 2) }, T0 + 5000]);
    const t = fires(s, T0 + 12_000);
    expect(t.pending!.targets.map((x) => x.status)).toEqual(['countered', 'accepted']);
    const u = fires(t, T0 + 17_000);
    expect(u.pending!.targets.map((x) => x.status)).toEqual(['cancelled', 'paying']);
    expect(nextDeadline(u)).toBe(T0 + 62_000);
  });
  it('one timeout resolves everything overdue', () => {
    const s = run(table({ seats: [{ hand: [act('shagun')] }, { bank: [cash(10)] }, { bank: [cash(5)] }] }), { type: 'shagun', seat: 0, card: act('shagun') });
    expect(run(s, [tick, T0 + 30_000]).pending!.targets.map((x) => x.status)).toEqual(['paying', 'paying']);
  });
  it('is over when the game is', () => {
    const s = run(table({ seats: [{ hand: [prop('koc')], sets: [
      { group: 'gehra', cards: GEHRA }, { group: 'mitti', cards: MITTI }, { group: 'laal', cards: LAAL.slice(0, 2) },
    ] }, {}] }), { type: 'layProperty', seat: 0, card: prop('koc'), group: 'laal' });
    expect(nextDeadline(s)).toBeNull();
  });
});

describe('absent players', () => {
  const away = (seat: number, connected = false) => ({ type: 'connection', seat, connected }) as const;

  it('connection changes are recorded once', () => {
    const s = run(table({ seats: [{}, {}] }), [away(1), T0 + 7]);
    expect(s.players[1]).toMatchObject({ connected: false, disconnectedAt: T0 + 7 });
    rejects(s, away(1), 'noChange');
    rejects(s, away(2), 'illegalTarget');
    expect(run(s, away(1, true)).players[1]).toMatchObject({ connected: true, disconnectedAt: null });
  });
  it('cut the turn clock short, unless they return', () => {
    const s = run(table({ seats: [{}, {}] }), [away(0), T0 + 1000]);
    fires(s, T0 + 31_000);
    expect(nextDeadline(run(s, [away(0, true), T0 + 2000]))).toBe(T0 + 45_000);
  });
  it('never lengthen a clock', () => {
    expect(nextDeadline(run(table({ seats: [{}, {}] }), [away(0), T0 + 40_000]))).toBe(T0 + 45_000);
  });
  it('do not touch clocks that wait on someone else', () => {
    const s = run(table({ seats: seats() }), [away(0), T0 - 29_000], chori);
    expect(nextDeadline(s)).toBe(T0 + 12_000);
    const t = run(s, { type: 'nahi', seat: 1, against: 0, card: act('nahi', 2) });
    expect(nextDeadline(t)).toBe(T0 + 1000);
  });
  it('are played for at once, several in a row', () => {
    const s = run(table({ seats: [{}, { awaySince: 0 }, { awaySince: 0 }, {}] }), { type: 'endTurn', seat: 0 });
    expect(nextDeadline(s)).toBe(30_000);
    const t = run(s, tick);
    expect(t.turn).toMatchObject({ seat: 3, number: 4 });
    expect(t.players.map((p) => p.timeouts)).toEqual([0, 1, 1, 0]);
  });
  it('are paid for at once as well', () => {
    const s = run(table({ seats: [{ hand: [act('vasooli')] }, { awaySince: 0, bank: [cash(10)] }] }),
      { type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 }, tick);
    expect(types(s.last)).toEqual(['accepted', 'paid']);
    expect(s.phase).toBe('action');
  });
  it('with everyone away, one timeout plays one turn each and stops', () => {
    const s = run(table({ seats: [{ awaySince: 0 }, { awaySince: 0 }, { awaySince: 0 }] }), tick);
    expect(s.turn).toMatchObject({ seat: 0, number: 4 });
    expect(s.players.map((p) => p.timeouts)).toEqual([1, 1, 1]);
  });
});

describe('the clock keeps the best card', () => {
  it('gives up any-group wilds last', () => {
    const base = createGame({ seed: 'keep', players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], now: 0 });
    const hand = ['wild-any-01', 'cash-01-01', 'cash-01-02', 'cash-02-01', 'cash-03-01', 'cash-04-01', 'cash-05-01', 'cash-10-01', 'prop-mum-01'];
    const state = { ...base, players: base.players.map((p) => (p.seat === 0 ? { ...p, hand } : p)) };
    expect(autoDiscard(state, 0)).toEqual(['cash-01-01', 'cash-01-02']);
  });
});
