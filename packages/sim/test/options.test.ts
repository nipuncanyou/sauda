/** Table options, worked by hand from docs/rulings.md part E. */
import { createGame, rentFor } from '@sauda/rules';
import { card, DEFAULT_RULES, GROUPS, GROUP_INFO, type Card, type Group, type RulesConfig } from '@sauda/contracts';
import { describe, expect, test } from 'vitest';
import { canArrange } from '../src/game.js';
import { checkStart } from '../src/referee.js';
import { Rng } from '../src/rng.js';
import { Play, table } from './table.js';

const people = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const begin = (o: Partial<RulesConfig>) => {
  const s = createGame({ seed: 'opt', players: people, config: { ...DEFAULT_RULES, ...o }, now: 0 });
  expect(checkStart(s, people, 0)).toEqual([]);
  return s;
};

describe('decks and cards', () => {
  test('two and three decks: 212 and 318 cards, all different', () => {
    for (const decks of [2, 3]) {
      const s = begin({ decks });
      const all = [...s.drawPile, ...s.players.flatMap((p) => p.hand)];
      expect(new Set(all).size).toBe(106 * decks);
    }
  });
  test('cards left out are left out of every deck', () => {
    const s = begin({ decks: 2, without: ['kabza', 'chalo'] });
    const all = [...s.drawPile, ...s.players.flatMap((p) => p.hand)];
    expect(all).toHaveLength(212 - 2 * 12);
    expect(all.some((c) => c.includes('kabza') || c.includes('chalo'))).toBe(false);
  });
  test('nobody is dealt more than the hand limit', () => {
    expect(begin({ startHand: 10, handLimit: 6 }).players.map((p) => p.hand.length)).toEqual([6, 6]);
    expect(begin({ startHand: 3 }).players.map((p) => p.hand.length)).toEqual([3, 3]);
  });
  test('the same city from two decks fills one set; two full sets of a group are still one group', () => {
    const p = new Play(table([{ hand: ['prop-kan-01-d2'], sets: [['mitti', ['prop-kan-01']], ['gehra', ['prop-mum-01', 'prop-mum-01-d2']], ['gehra', ['prop-del-01', 'prop-del-01-d2']]] }, {}], { config: { decks: 2 } }))
      .do({ type: 'layProperty', seat: 0, card: 'prop-kan-01-d2', group: 'mitti' });
    expect(p.sets(0)).toContain('mitti:prop-kan-01+prop-kan-01-d2');
    expect(p.s.phase).toBe('action');
  });
  test('three do gunas in hand: still only two with one rent card', () => {
    const p = new Play(table([{ hand: ['rent-hara-gehra-01', 'act-doguna-01', 'act-doguna-02', 'act-doguna-01-d2'], sets: [['gehra', ['prop-mum-01']]] }, { bank: ['cash-10-01', 'cash-10-01-d2'] }], { config: { decks: 2, playsPerTurn: 6 } }))
      .do({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'gehra', doubles: ['act-doguna-01', 'act-doguna-01-d2'], target: null });
    expect(rentFor(p.s, 0, 'gehra')).toBe(3);
    expect(p.s.pending!.effect).toMatchObject({ amount: 12 });
    expect(p.s.turn.playsUsed).toBe(3);
  });
});

describe('the turn', () => {
  const draws = (hand: string[], drawPerTurn: number): number => new Play(table([{ hand }, {}], { phase: 'awaitDraw', config: { drawPerTurn } })).do({ type: 'draw', seat: 0 }).hand(0).length - hand.length;
  test('drawing: as set, and never fewer than five on an empty hand', () => {
    expect([draws(['cash-01-01'], 1), draws(['cash-01-01'], 4), draws([], 1), draws([], 5)]).toEqual([1, 4, 5, 5]);
  });
  test('chalo still draws two', () => {
    expect(new Play(table([{ hand: ['act-chalo-01'] }, {}], { config: { drawPerTurn: 5 } })).do({ type: 'chalo', seat: 0, card: 'act-chalo-01' }).hand(0)).toHaveLength(2);
  });
  test('plays per turn', () => {
    new Play(table([{ hand: ['cash-01-01', 'cash-01-02'] }, {}], { config: { playsPerTurn: 1 } }))
      .do({ type: 'bank', seat: 0, card: 'cash-01-01' }).no({ type: 'bank', seat: 0, card: 'cash-01-02' }, 'noPlaysLeft');
    const p = new Play(table([{ hand: ['cash-01-01', 'cash-01-02', 'cash-01-03', 'cash-01-04'] }, {}], { config: { playsPerTurn: 4 } }));
    for (const card of ['cash-01-01', 'cash-01-02', 'cash-01-03', 'cash-01-04']) p.do({ type: 'bank', seat: 0, card });
  });
  test('hand limit, by choice and by the clock', () => {
    const hand = ['cash-01-01', 'cash-01-02', 'cash-01-03', 'cash-02-01', 'cash-02-02', 'cash-02-03'];
    const p = new Play(table([{ hand }, {}], { config: { handLimit: 5 } })).do({ type: 'endTurn', seat: 0 });
    expect(p.s.phase).toBe('discard');
    p.do({ type: 'timeout' }, 45_000);
    expect(p.hand(0)).toEqual(hand.slice(1));
    expect(new Play(table([{ hand: [...hand, 'cash-03-01', 'cash-03-02', 'cash-03-03'] }, {}], { config: { handLimit: 9 } })).do({ type: 'endTurn', seat: 0 }).s.turn.seat).toBe(1);
  });
});

describe('round limit', () => {
  const four = (p: Play): Play => { for (const seat of [0, 1, 0, 1]) p.do({ type: 'draw', seat }).do({ type: 'endTurn', seat }); return p; };
  test('the last turn of the last round ends the game, in the R15 order', () => {
    // Two rounds for two players. Seat 1 has the full set, seat 0 the money.
    const s = table([{ bank: ['cash-10-01'] }, { sets: [['mitti', ['prop-kan-01', 'prop-pat-01']]] }], { phase: 'awaitDraw', config: { roundLimit: 2, handLimit: 12 } });
    const p = four(new Play(s));
    expect(p.s).toMatchObject({ phase: 'over', winner: 1, turn: { number: 4 } });
    expect(p.events.at(-1)).toMatchObject({ type: 'won', by: 'rounds', groups: ['mitti'] });
  });
  test('it also ends a game where stuck games are left alone', () => {
    const p = four(new Play(table([{ bank: ['cash-10-01'] }, {}], { phase: 'awaitDraw', config: { roundLimit: 2, handLimit: 12, stuckGame: 'none' } })));
    expect(p.s).toMatchObject({ phase: 'over', winner: 0 });
  });
});

test('the unwinnable check agrees with trying every arrangement of wilds', () => {
  const rng = new Rng('arrange');
  const props = Object.values(GROUPS).flatMap((g) => GROUP_INFO[g].cities.map(([slug]) => card(`prop-${slug}-01`)));
  const wilds = ['mitti-aasman-01', 'aasman-rail-01', 'gulabi-santri-01', 'gulabi-santri-02', 'laal-peela-01', 'laal-peela-02', 'gehra-hara-01', 'hara-rail-01', 'rail-seva-01', 'any-01', 'any-02'].map((w) => card(`wild-${w}`));
  const brute = (cards: readonly Card[], need: number): boolean => {
    const have = new Map<Group, number>();
    const w = cards.filter((c) => { if (c.kind === 'property') have.set(c.group, (have.get(c.group) ?? 0) + 1); return c.kind === 'wild'; });
    const go = (i: number): boolean => {
      const c = w[i];
      if (c?.kind !== 'wild') return GROUPS.filter((g) => (have.get(g) ?? 0) >= GROUP_INFO[g].size).length >= need;
      return c.groups.some((g) => { have.set(g, (have.get(g) ?? 0) + 1); const ok = go(i + 1); have.set(g, have.get(g)! - 1); return ok; });
    };
    return go(0);
  };
  let yes = 0;
  for (let i = 0; i < 400; i++) {
    const cards = [...rng.shuffle(props).slice(0, 4 + rng.int(8)), ...rng.shuffle(wilds).slice(0, rng.int(6))];
    const need = 1 + rng.int(4);
    const want = brute(cards, need);
    yes += Number(want);
    expect(canArrange(cards, need)).toBe(want);
  }
  expect(yes).toBeGreaterThan(50);
  expect(yes).toBeLessThan(350);
});
