import {
  DECK, DEFAULT_RULES,
  type Action, type CardId, type GameEvent, type GameState, type Group, type RejectCode, type RulesConfig,
} from '@sauda/contracts';
import { expect } from 'vitest';
import { applyAction, checkInvariants } from '../src/index.js';

export const T0 = 1_000_000;

export interface SeatSpec {
  hand?: CardId[];
  bank?: CardId[];
  /** Set ids are s1, s2, ... in the order written, across all seats. */
  sets?: { group: Group; cards: CardId[]; house?: CardId; hotel?: CardId }[];
  awaySince?: number;
}
export interface Spec {
  seats: SeatSpec[];
  config?: Partial<RulesConfig>;
  turn?: number;
  phase?: 'awaitDraw' | 'action' | 'discard';
  playsUsed?: number;
  /** Top of the draw pile. */
  draw?: CardId[];
  discard?: CardId[];
  /** Where cards named nowhere go: under the draw pile (default) or into the discard pile. */
  restTo?: 'draw' | 'discard';
}

/** Builds a legal state directly. By default it is seat 0's action phase with nothing played. */
export function table(spec: Spec): GameState {
  let nextSetId = 1;
  const players = spec.seats.map((s, seat) => ({
    seat, id: `p${seat}`, name: `P${seat}`,
    hand: s.hand ?? [], bank: s.bank ?? [],
    sets: (s.sets ?? []).map((x) => ({
      id: `s${nextSetId++}`, group: x.group, cards: x.cards, house: x.house ?? null, hotel: x.hotel ?? null,
    })),
    connected: s.awaySince === undefined, disconnectedAt: s.awaySince ?? null, timeouts: 0,
  }));
  const used = new Set([
    ...players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((s) => [...s.cards, s.house, s.hotel])]),
    ...(spec.draw ?? []), ...(spec.discard ?? []),
  ]);
  const rest = DECK.map((c) => c.id).filter((id) => !used.has(id));
  const phase = spec.phase ?? 'action';
  // Laid-out positions are about sets unless a test names the money (win.test.ts).
  const config = { ...DEFAULT_RULES, moneyToWin: 0, ...spec.config };
  const state: GameState = {
    version: 0, seed: 'test', rng: '0123456789abcdef0123456789abcdef', config, players,
    turn: {
      number: 1, seat: spec.turn ?? 0, playsUsed: spec.playsUsed ?? 0, drawn: phase !== 'awaitDraw',
      startedAt: T0, deadline: T0 + config.turnSeconds * 1000, extensionsUsed: 0, dryTurns: 0,
    },
    phase, pending: null,
    drawPile: [...(spec.draw ?? []), ...(spec.restTo === 'discard' ? [] : rest)],
    discard: [...(spec.restTo === 'discard' ? rest : []), ...(spec.discard ?? [])],
    nextSetId, winner: null, log: [],
  };
  expect(checkInvariants(state)).toEqual([]);
  return state;
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

/** Applies actions that must all succeed. The input is frozen, so any mutation throws. */
export function run(state: GameState, ...actions: (Action | [Action, number])[]): GameState & { last: GameEvent[] } {
  let s = state;
  let last: GameEvent[] = [];
  for (const item of actions) {
    const [action, now] = Array.isArray(item) ? item : [item, T0];
    const r = applyAction(freeze(s), action, { now });
    if (!r.ok) throw new Error(`${JSON.stringify(action)} rejected: ${r.code}`);
    expect(checkInvariants(r.state)).toEqual([]);
    expect(r.state.version).toBe(s.version + 1);
    expect(r.state.log.slice(s.log.length)).toEqual(r.events);
    s = r.state;
    last = r.events;
  }
  return Object.assign({ ...s }, { last });
}

export function rejects(state: GameState, action: Action, code: RejectCode, now = T0): void {
  const before = JSON.stringify(state);
  expect(applyAction(freeze(state), action, { now })).toEqual({ ok: false, code });
  expect(JSON.stringify(state)).toBe(before);
}

export const types = (events: GameEvent[]) => events.map((e) => e.type);
export const setsOf = (s: GameState, seat: number) =>
  s.players[seat]!.sets.map((x) => [x.group, ...x.cards, ...(x.house ? ['+house'] : []), ...(x.hotel ? ['+hotel'] : [])].join(' '));

// Short names for cards used all over the tests.
export const cash = (value: number, copy = 1) => `cash-${String(value).padStart(2, '0')}-0${copy}`;
export const prop = (slug: string) => `prop-${slug}-01`;
export const act = (name: string, copy = 1) => `act-${name.toLowerCase()}-0${copy}`;
export const GEHRA = [prop('mum'), prop('del')];
export const MITTI = [prop('kan'), prop('pat')];
export const SEVA = [prop('bij'), prop('jal')];
export const GULABI = [prop('var'), prop('amr'), prop('ind')];
export const LAAL = [prop('jai'), prop('goa'), prop('koc')];
export const AASMAN = [prop('deh'), prop('bhu'), prop('guw')];
export const RAIL = [prop('raj'), prop('sha'), prop('van'), prop('dec')];
