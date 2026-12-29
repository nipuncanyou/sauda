import { DECK, DEFAULT_RULES, GameState, type GameRecord, type RulesConfig } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { applyAction, checkInvariants, createGame, legalActions, nextDeadline, replay, stateHash } from '../src/index.js';
import { Rng } from '../src/rng.js';
import { T0 } from './helper.js';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const game = (seed: string, n = 4) => createGame({ seed, players: people(n), now: T0 });

describe('createGame', () => {
  it('deals five each, leaves the rest and starts seat 0', () => {
    for (let n = 2; n <= 5; n++) {
      const s = game('deal', n);
      expect(GameState.parse(s)).toEqual(s);
      expect(checkInvariants(s)).toEqual([]);
      expect(s.players.map((p) => p.hand.length)).toEqual(Array(n).fill(5));
      expect(s.drawPile).toHaveLength(106 - 5 * n);
      expect(s).toMatchObject({ phase: 'awaitDraw', version: 0, config: DEFAULT_RULES, turn: { seat: 0, number: 1, deadline: T0 + 45_000 } });
      expect(s.log.map((e) => e.type)).toEqual(['dealt', 'turnStarted']);
    }
  });

  it('draws seats first, then shuffles, then deals one at a time from seat 0', () => {
    const rng = Rng.fromSeed('order');
    const seats = rng.shuffle(people(3));
    const deck = rng.shuffle(DECK.map((c) => c.id));
    const s = game('order', 3);
    expect(s.players.map((p) => p.id)).toEqual(seats.map((p) => p.id));
    expect(s.players.map((p) => p.seat)).toEqual([0, 1, 2]);
    s.players.forEach((p, seat) => expect(p.hand).toEqual([0, 1, 2, 3, 4].map((round) => deck[round * 3 + seat])));
    expect(s.drawPile).toEqual(deck.slice(15));
    expect(s.rng).toBe(rng.save());
  });

  it('is repeatable, and different for another seed', () => {
    expect(stateHash(game('a'))).toBe(stateHash(game('a')));
    expect(stateHash(game('a'))).not.toBe(stateHash(game('b')));
  });

  it('merges config over the defaults and refuses a bad player count', () => {
    const s = createGame({ seed: 'c', players: people(2), config: { setsToWin: 1 }, now: T0 });
    expect(s.config).toEqual({ ...DEFAULT_RULES, setsToWin: 1 });
    expect(() => game('x', 1)).toThrow(RangeError);
    expect(() => game('x', 6)).toThrow(RangeError);
  });
});

describe('generator', () => {
  it('matches the published xoshiro128** values for state 1, 2, 3, 4', () => {
    const rng = Rng.load('00000001000000020000000300000004');
    expect([rng.next(), rng.next(), rng.next()]).toEqual([11520, 0, 5927040]);
  });

  it('survives saving and loading', () => {
    const a = Rng.fromSeed('save');
    a.next();
    const b = Rng.load(a.save());
    expect(b.next()).toBe(a.next());
  });

  it('is even over every order of four items', () => {
    const rng = Rng.fromSeed('fair');
    const seen = new Map<string, number>();
    for (let i = 0; i < 24_000; i++) {
      const key = rng.shuffle([1, 2, 3, 4]).join('');
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(24);
    const chi = [...seen.values()].reduce((sum, n) => sum + (n - 1000) ** 2 / 1000, 0);
    expect(chi).toBeLessThan(49.7); // 23 degrees of freedom, p = 0.001
  });

  it('throws away values that would bias the result', () => {
    const rng = Rng.fromSeed('bias');
    const values = [2 ** 32 - 1, 7];
    rng.next = () => values.shift()!;
    expect(rng.below(3)).toBe(1);
  });
});

describe('stateHash', () => {
  it('ignores key order and undefined, and sees every value', () => {
    const s = game('h');
    const flipped = Object.fromEntries(Object.entries(s).reverse()) as unknown as GameState;
    expect(stateHash(flipped)).toBe(stateHash(s));
    expect(stateHash({ ...s, extra: undefined } as GameState)).toBe(stateHash(s));
    expect(stateHash({ ...s, version: 1 })).not.toBe(stateHash(s));
    expect(stateHash(s)).toMatch(/^[0-9a-f]{32}$/);
  });
});

/** Plays seeded random legal moves, with absences and timeouts. */
export function randomGame(seed: string, n: number, config: RulesConfig, check: boolean): { record: GameRecord; state: GameState } {
  const rng = Rng.fromSeed(`${seed}/moves`);
  const players = people(n);
  let state = createGame({ seed, players, config, now: T0 });
  const actions: GameRecord['actions'] = [];
  let now = T0;
  while (state.phase !== 'over' && actions.length < 5000) {
    now += rng.below(3000);
    const moves = state.players.flatMap((p) => legalActions(state, p.seat));
    if (check) expect(moves.length).toBeGreaterThan(0);
    let action: GameRecord['actions'][number]['action'] = moves[rng.below(moves.length)]!;
    const roll = rng.below(40);
    const p = state.players[rng.below(n)]!;
    if (roll === 0) action = { type: 'connection', seat: p.seat, connected: !p.connected };
    if (roll === 1) {
      action = { type: 'timeout' };
      now = Math.max(now, nextDeadline(state)!);
    }
    const before = check ? JSON.stringify(state) : '';
    const r = applyAction(state, action, { now });
    if (!r.ok) throw new Error(`${seed}: legal move ${JSON.stringify(action)} rejected ${r.code}`);
    if (check) {
      expect(JSON.stringify(state)).toBe(before);
      expect(checkInvariants(r.state)).toEqual([]);
    }
    state = r.state;
    actions.push({ at: now, action });
  }
  return { state, record: { seed, startedAt: T0, config, players, actions, finalHash: stateHash(state) } };
}

describe('whole games', () => {
  // Four parts of ten games, so a busy machine does not run one test out of time.
  it.each([0, 10, 20, 30])('games from %i: every legal move is accepted, nothing breaks, and the record replays to the same hash', (first) => {
    for (let i = first; i < first + 10; i++) {
      const config = {
        ...DEFAULT_RULES,
        allowOverpay: i % 2 === 0,
        anyWildPays: i % 4 > 1,
        winCheck: i % 8 > 3 ? 'ownTurnOnly' as const : 'immediate' as const,
      };
      const { state, record } = randomGame(`g${i}`, 2 + (i % 4), config, true);
      expect(GameState.parse(state)).toEqual(state);
      expect(state.phase).toBe('over');
      expect(stateHash(replay(record))).toBe(record.finalHash);
    }
  });

  it('replay names the action that fails', () => {
    const { record } = randomGame('r', 3, DEFAULT_RULES, false);
    const actions = record.actions.slice(0, 1).concat({ at: T0, action: { type: 'draw', seat: 4 } });
    expect(() => replay({ ...record, actions })).toThrow('action 1 (draw) rejected: notYourTurn');
  });
});
