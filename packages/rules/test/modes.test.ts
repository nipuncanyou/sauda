import { ACTION_NAMES, card, CARDS, DEFAULT_RULES, deckOf, MODES, RulesConfig, StateView, type GameEvent, type GameState } from '@sauda/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyAction, checkInvariants, createGame, eventsFor, fullGroups, legalActions, stateFromView, viewFor } from '../src/index.js';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `secret-${i}`, name: `P${i}` }));
const SKIP = new Set(['extend', 'moveBuildings']);

/** Plays legal moves chosen by a small fixed hash until the game ends or `cap` is reached. */
function play(config: Partial<RulesConfig>, n: number, seed: string, cap = 2500, look: (s: GameState, e: GameEvent[]) => void = () => {}): GameState {
  let s = createGame({ seed, players: people(n), config, now: 0 });
  look(s, s.log);
  for (let i = 0; i < cap && s.phase !== 'over'; i++) {
    const seat = s.players.find((p) => legalActions(s, p.seat).length > 0)!.seat;
    const all = legalActions(s, seat).filter((m) => !SKIP.has(m.type) && (m.type !== 'moveWild' || i % 11 === 0));
    const plays = all.filter((m) => m.type !== 'endTurn');
    const from = plays.length > 0 ? plays : all;
    const pick = from[Math.imul(i + 7, 2654435761) % from.length >>> 0] ?? from[0]!;
    const r = applyAction(s, pick, { now: i });
    if (!r.ok) throw new Error(`${pick.type}: ${r.code}`);
    s = r.state;
    if (i % 5 === 0 || s.phase === 'over') expect(checkInvariants(s)).toEqual([]);
    look(s, r.events);
  }
  return s;
}

describe('table options', () => {
  it('leaves the printed game alone, except that money is private', () => {
    expect(DEFAULT_RULES).toMatchObject({ decks: 1, without: [], startHand: 5, drawPerTurn: 2, playsPerTurn: 3, handLimit: 7, openHands: false, closedBanks: true, roundLimit: 0 });
    expect(MODES[0].rules).toEqual({});
  });
  it('gives every copy its own id and the same face', () => {
    expect(Object.keys(CARDS)).toHaveLength(318);
    expect(new Set(deckOf(3).map((c) => c.id)).size).toBe(318);
    const { id: _a, ...one } = card('prop-mum-01');
    const { id: _b, ...two } = card('prop-mum-01-d2');
    expect(two).toEqual(one);
  });
  it.each(MODES.map((m) => [m.id, m.rules] as const))('%s plays whole games', (_id, rules) => {
    RulesConfig.parse({ ...DEFAULT_RULES, ...rules });
    for (const n of [2, 5]) for (const seed of ['m1', 'm2', 'm3']) {
      const end = play(rules, n, seed);
      expect(end.phase, `${n} players, ${seed}`).toBe('over');
    }
  });
  it('holds every rule under any mix of options', () => {
    fc.assert(fc.property(fc.record({
      decks: fc.integer({ min: 1, max: 3 }), without: fc.subarray([...ACTION_NAMES]), startHand: fc.integer({ min: 3, max: 10 }),
      drawPerTurn: fc.integer({ min: 1, max: 5 }), playsPerTurn: fc.integer({ min: 1, max: 6 }), handLimit: fc.integer({ min: 5, max: 12 }),
      openHands: fc.boolean(), closedBanks: fc.boolean(), roundLimit: fc.integer({ min: 0, max: 12 }), setsToWin: fc.integer({ min: 1, max: 5 }),
      allowOverpay: fc.boolean(),
    }), fc.integer({ min: 2, max: 5 }), fc.string({ minLength: 1, maxLength: 8 }), (config, n, seed) => { play(config, n, seed, 220); }), { numRuns: 60 });
  }, 60_000);
  it('never deals more than a player may keep', () => {
    const s = createGame({ seed: 'x', players: people(5), config: { startHand: 10, handLimit: 6 }, now: 0 });
    expect(s.players.map((p) => p.hand.length)).toEqual([6, 6, 6, 6, 6]);
  });
  it('keeps removed cards out of the game', () => {
    const s = createGame({ seed: 'x', players: people(2), config: { decks: 2, without: ['kabza', 'nahi'] }, now: 0 });
    const all = [...s.drawPile, ...s.players.flatMap((p) => p.hand)];
    expect(all).toHaveLength(2 * (106 - 5));
    expect(all.some((id) => /^act-(kabza|nahi)/.test(id))).toBe(false);
  });
  it('decides on the last turn of the last round', () => {
    const end = play({ roundLimit: 2, setsToWin: 5 }, 3, 'r1');
    expect(end.turn.number).toBe(6);
    expect(end.log.at(-1)).toMatchObject({ type: 'won', by: 'rounds' });
    expect(fullGroups(end.players[end.winner!]!).length).toBe(Math.max(...end.players.map((p) => fullGroups(p).length)));
  });
});

describe('open and closed tables', () => {
  it('shows every hand only when hands are open, and still hides the pile', () => {
    play({ openHands: true }, 3, 'o1', 200, (s, e) => {
      const v = viewFor(s, 0);
      StateView.parse(v);
      expect(v.players.map((p) => p.hand)).toEqual(s.players.map((p) => p.hand));
      if (s.phase === 'over') return;
      const sent = JSON.stringify([v, eventsFor(e, 0, s.config)]);
      const known = new Set(e.flatMap((x) => ('cards' in x ? x.cards : [])));
      for (const id of s.drawPile) if (!known.has(id)) expect(sent.includes(`"${id}"`)).toBe(false);
      expect(legalActions(stateFromView(v), 0)).toEqual(legalActions(s, 0));
    });
  });
  it('hides what rivals bank when banks are closed, until the game is over', () => {
    let checked = 0;
    const end = play({ closedBanks: true }, 3, 'c1', 2500, (s, e) => {
      if (s.phase === 'over') return;
      const v = viewFor(s, 0);
      StateView.parse(v);
      expect(legalActions(stateFromView(v), 0)).toEqual(legalActions(s, 0));
      expect(v.players[0]!.bank).toEqual(s.players[0]!.bank);
      const sent = JSON.stringify([v, eventsFor(e.filter((x) => x.type !== 'paid'), 0, s.config)]);
      for (const p of s.players.slice(1)) {
        expect(v.players[p.seat]!.bankCount).toBe(p.bank.length);
        for (const id of p.bank) { expect(sent.includes(`"${id}"`)).toBe(false); checked++; }
      }
    });
    expect(checked).toBeGreaterThan(200);
    expect(viewFor(end, 0).players[1]!.bank).toEqual(end.players[1]!.bank);
  });
});
