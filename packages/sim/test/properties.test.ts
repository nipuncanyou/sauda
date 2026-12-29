import { applyAction, checkInvariants, createGame, legalActions, nextDeadline, replay, rentFor, stateHash, suggestPayment } from '@sauda/rules';
import { DECK, DEFAULT_RULES, GROUPS, type Action, type GameState, type Group, type PlayerAction, type RulesConfig } from '@sauda/contracts';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { deadPosition, deepFreeze, mixedOptions, playGame } from '../src/game.js';
import { judge } from '../src/legality.js';
import { bestPayment, rentOf, waits } from '../src/model.js';
import { decide, POLICY_NAMES } from '../src/policies.js';
import { checkStart, checkStep, inspect } from '../src/referee.js';
import { Rng } from '../src/rng.js';
import { table } from './table.js';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const ODD = ['constructor', '__proto__', 'toString', 'nope', 'cash-99-01'];

/** Any action at all, aimed at real cards most of the time so that the later checks are reached too. */
function anything(s: GameState, rng: Rng): Action {
  const seat = rng.chance(0.8) ? rng.pick(waits(s).map((w) => w.seat)) : rng.int(5);
  const me = s.players[seat] ?? s.players[0]!;
  const target = rng.int(5);
  const them = s.players[target] ?? s.players[0]!;
  const any = (): string => (rng.chance(0.1) ? rng.pick(ODD) : rng.pick(DECK).id);
  const from = (xs: readonly string[]): string => (xs.length && rng.chance(0.85) ? rng.pick(xs) : any());
  const on = (p: typeof me): string[] => p.sets.flatMap((x) => [...x.cards, ...(x.house ? [x.house] : []), ...(x.hotel ? [x.hotel] : [])]);
  const setId = (): string => rng.chance(0.8) && them.sets.length ? rng.pick(rng.chance(0.5) && me.sets.length ? me.sets : them.sets).id : `s${rng.int(60)}`;
  const card = from(me.hand);
  const group = rng.pick(GROUPS);
  const some = (xs: readonly string[]): string[] => Array.from({ length: rng.int(5) }, () => from(xs));
  switch (rng.int(21)) {
    case 0: return { type: 'draw', seat };
    case 1: return { type: 'bank', seat, card };
    case 2: return { type: 'layProperty', seat, card, group };
    case 3: return { type: 'moveWild', seat, card: from(on(me)), group };
    case 4: return { type: 'moveBuildings', seat, fromSet: setId(), toSet: setId() };
    case 5: return { type: 'build', seat, card, setId: setId() };
    case 6: return { type: 'chalo', seat, card };
    case 7: return { type: 'kabza', seat, card, target, setId: setId() };
    case 8: return { type: 'chori', seat, card, target, take: from(on(them)) };
    case 9: return { type: 'adlaBadli', seat, card, target, take: from(on(them)), give: from(on(me)) };
    case 10: return { type: 'vasooli', seat, card, target };
    case 11: return { type: 'shagun', seat, card };
    case 12: return { type: 'rent', seat, card, group, doubles: some(me.hand).slice(0, rng.int(3)), target: rng.chance(0.5) ? null : target };
    case 13: return { type: 'nahi', seat, card, against: target };
    case 14: return { type: 'accept', seat, against: target };
    case 15: return { type: 'pay', seat, cards: some([...me.bank, ...on(me)]) };
    case 16: return { type: 'discard', seat, cards: [...some(me.hand), card] };
    case 17: return { type: 'extend', seat };
    case 18: return { type: 'endTurn', seat };
    case 19: return { type: 'connection', seat, connected: rng.chance(0.7) };
    default: return { type: 'timeout' };
  }
}

/** Every enumerable move of a seat that the documents allow. Payments and discards are left out. */
function allowed(s: GameState, seat: number, now: number): string[] {
  const out: PlayerAction[] = [{ type: 'draw', seat }, { type: 'extend', seat }, { type: 'endTurn', seat }];
  const me = s.players[seat]!;
  const others = s.players.filter((p) => p.seat !== seat);
  const doubles = me.hand.filter((c) => c.startsWith('act-doguna'));
  for (const card of me.hand) {
    out.push({ type: 'bank', seat, card }, { type: 'chalo', seat, card }, { type: 'shagun', seat, card });
    for (const group of GROUPS) {
      out.push({ type: 'layProperty', seat, card, group });
      for (const d of [[], ...doubles.map((x) => [x]), ...doubles.flatMap((x, i) => doubles.slice(i + 1).map((y) => [x, y]))]) {
        for (const target of [null, ...others.map((p) => p.seat)]) out.push({ type: 'rent', seat, card, group, doubles: d, target });
      }
    }
    for (const x of me.sets) out.push({ type: 'build', seat, card, setId: x.id });
    for (const p of others) {
      out.push({ type: 'vasooli', seat, card, target: p.seat }, { type: 'nahi', seat, card, against: p.seat });
      for (const x of p.sets) {
        out.push({ type: 'kabza', seat, card, target: p.seat, setId: x.id });
        for (const take of x.cards) {
          out.push({ type: 'chori', seat, card, target: p.seat, take });
          for (const y of me.sets) for (const give of y.cards) out.push({ type: 'adlaBadli', seat, card, target: p.seat, take, give });
        }
      }
    }
  }
  for (const p of others) out.push({ type: 'accept', seat, against: p.seat });
  for (const x of me.sets) {
    for (const card of x.cards) for (const group of GROUPS) out.push({ type: 'moveWild', seat, card, group });
    for (const y of me.sets) out.push({ type: 'moveBuildings', seat, fromSet: x.id, toSet: y.id });
  }
  return out.filter((a) => judge(s, a, now) === null).map(canon).sort();
}
const canon = (a: PlayerAction): string => JSON.stringify(Object.entries(a).map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v] as const).sort(([x], [y]) => (x < y ? -1 : 1)));

const setup = fc.record({ seed: fc.string({ minLength: 1, maxLength: 12 }), players: fc.integer({ min: 2, max: 5 }), varied: fc.boolean() });
const config = (seed: string, varied: boolean): RulesConfig => ({ ...DEFAULT_RULES, ...(varied ? mixedOptions(seed) : {}) });

describe('random and illegal actions', () => {
  test('never throw, never change anything when refused, and agree with the documents on what is legal', async () => {
    await fc.assert(fc.property(setup, ({ seed, players, varied }) => {
      const rng = new Rng(seed);
      let now = 5000;
      let s = createGame({ seed, players: people(players), config: config(seed, varied), now });
      expect(checkStart(s, people(players), now)).toEqual([]);
      for (let i = 0; i < 700 && s.phase !== 'over'; i++) {
        now += rng.int(1500);
        const legal = i % 3 === 0;
        const action: Action = legal ? decide(rng.pick(['random', 'builder', 'charger'] as const), s, rng.pick(waits(s)).seat, rng, legalActions) : anything(s, rng);
        const before = i % 7 === 0 ? JSON.stringify(s) : null;
        const r = applyAction(deepFreeze(s), deepFreeze(action), { now });
        const codes = judge(s, action, now);
        const what = `${JSON.stringify(action)} in ${s.phase}`;
        if (before !== null) expect(JSON.stringify(s)).toBe(before);
        if (!r.ok) {
          expect(Object.keys(r)).not.toContain('state');
          expect(codes, `${what}: refused as ${r.code}`).not.toBeNull();
          expect(codes, what).toContain(r.code);
          continue;
        }
        expect(codes, `${what}: accepted`).toBeNull();
        expect(checkStep(s, action, now, r.state, r.events), what).toEqual([]);
        s = r.state;
      }
      expect(checkInvariants(s)).toEqual([]);
    }), { numRuns: 80, seed: 20261229 });
  });

  test('legalActions lists exactly the moves the documents allow', async () => {
    await fc.assert(fc.property(setup, ({ seed, players, varied }) => {
      const rng = new Rng(seed);
      let now = 0;
      let s = createGame({ seed, players: people(players), config: config(seed, varied), now });
      for (let i = 0; i < 160 && s.phase !== 'over'; i++) {
        now += 100;
        const waiting = waits(s).map((w) => w.seat);
        const seat = rng.pick(waiting);
        const t = s.pending?.targets.find((x) => x.seat === seat);
        if (i % 4 === 0 && t?.status !== 'paying' && s.phase !== 'discard') {
          expect([...new Set(legalActions(s, seat).map(canon))].sort()).toEqual([...new Set(allowed(s, seat, now))]);
        }
        const idle = s.players.map((p) => p.seat).filter((x) => !waiting.includes(x));
        if (idle.length) expect(legalActions(s, rng.pick(idle))).toEqual([]);
        for (const p of s.players) for (const g of GROUPS) expect(rentFor(s, p.seat, g)).toBe(rentOf(p.sets, g));
        if (t?.status === 'paying') expect([...suggestPayment(s, seat)!].sort()).toEqual(bestPayment(s.players[seat]!, t.due, s.config));
        const r = applyAction(s, decide('random', s, seat, rng, legalActions), { now });
        if (!r.ok) throw new Error(r.code);
        s = r.state;
      }
    }), { numRuns: 40, seed: 7 });
  });
});

describe('whole games', () => {
  test('every policy plays to an end, or to a position nobody can win', () => {
    for (const name of [...POLICY_NAMES.filter((n) => n !== 'hoarder'), null]) {
      for (let i = 0; i < 12; i++) {
        const g = playGame({ seed: `whole/${name}/${i}`, players: 2 + (i % 4), table: name, deep: i < 4 });
        expect(g.problems, g.seed).toEqual([]);
        expect(g.winner !== null || g.dead !== null).toBe(true);
      }
    }
  });
  test('the clock alone cannot stall: a game nobody plays keeps moving', () => {
    let s = createGame({ seed: 'idle', players: people(3), config: DEFAULT_RULES, now: 0 });
    for (let i = 0; i < 300; i++) {
      const now = nextDeadline(s)!;
      const r = applyAction(s, { type: 'timeout' }, { now });
      if (!r.ok) throw new Error(r.code);
      expect(checkStep(s, { type: 'timeout' }, now, r.state, r.events)).toEqual([]);
      s = r.state;
    }
    expect(s.turn.number).toBe(301);
  });
  test('a dead position is recognised, and one wild move from winning is not dead', () => {
    // Seat 0 has two full groups and laal two of three. Seats 1 to 4 share the rest so that none
    // holds more than one card of a group or three wilds: at best two groups each.
    const board = (spareWild: boolean): GameState => {
      const mine: [Group, string[]][] = [['mitti', ['prop-kan-01', 'prop-pat-01']], ['gehra', ['prop-mum-01', 'prop-del-01']], ['laal', ['prop-jai-01', 'prop-goa-01']]];
      if (spareWild) mine.push(['peela', ['wild-laal-peela-01']]);
      const used = new Set(mine.flatMap(([, c]) => c));
      const others = [1, 2, 3, 4].map(() => new Map<Group, string[]>());
      const nth = new Map<string, number>();
      for (const c of DECK) {
        if (used.has(c.id) || (c.kind !== 'property' && c.kind !== 'wild')) continue;
        const g = c.kind === 'property' ? c.group : c.any ? 'hara' : c.groups[0]!;
        const k = c.kind === 'property' ? g : 'wild';
        const n = nth.get(k) ?? 0;
        nth.set(k, n + 1);
        const m = others[n % 4]!;
        m.set(g, [...(m.get(g) ?? []), c.id]);
      }
      return table([{ sets: mine, bank: DECK.filter((c) => c.kind !== 'property' && c.kind !== 'wild').map((c) => c.id) },
        ...others.map((m) => ({ sets: [...m].map(([g, c]): [Group, string[]] => [g, c]) }))], { phase: 'awaitDraw' });
    };
    expect(deadPosition(board(false))).toBe('empty');
    expect(deadPosition(board(true))).toBeNull();
  });
});

describe('determinism', () => {
  const games = [0, 1, 2, 3].map((i) => playGame({ seed: `det/${i}`, players: 2 + i, table: null, deep: true }));
  test('the same record always gives the same hash', () => {
    for (const g of games) {
      expect(g.problems).toEqual([]);
      expect(stateHash(replay(g.record))).toBe(g.record.finalHash);
      expect(stateHash(replay(JSON.parse(JSON.stringify(g.record))))).toBe(g.record.finalHash);
    }
  });
  test('key order does not matter, content does', () => {
    const flip = (x: unknown): unknown => (Array.isArray(x) ? x.map(flip)
      : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, flip(v)])) : x);
    const s = replay(games[1]!.record);
    expect(stateHash(flip(s) as GameState)).toBe(stateHash(s));
    expect(stateHash({ ...s, version: s.version + 1 })).not.toBe(stateHash(s));
    const rec = games[1]!.record;
    expect(stateHash(replay(flip(rec) as typeof rec))).toBe(rec.finalHash);
  });
  test('another seed gives another deal; the seat order also comes from the seed', () => {
    const at = (seed: string) => createGame({ seed, players: people(5), config: DEFAULT_RULES, now: 0 });
    expect(at('a').drawPile).not.toEqual(at('b').drawPile);
    expect(new Set(Array.from({ length: 40 }, (_, i) => at(`o${i}`).players[0]!.id)).size).toBe(5);
    expect(inspect(at('a'))).toEqual([]);
  });
});
