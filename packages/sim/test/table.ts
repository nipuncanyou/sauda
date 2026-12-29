import { applyAction, createGame } from '@sauda/rules';
import { deckOf, type Action, type CardId, type GameEvent, type GameState, type Group, type Phase, type RejectCode, type RulesConfig } from '@sauda/contracts';
import { expect } from 'vitest';
import { deepFreeze } from '../src/game.js';
import { judge } from '../src/legality.js';
import { checkStep, inspect } from '../src/referee.js';

export const T0 = 1_000_000;
export type SetSpec = [group: Group, cards: CardId[], house?: CardId | null, hotel?: CardId | null];
export interface Seat { hand?: CardId[]; bank?: CardId[]; sets?: SetSpec[] }
export interface Setup { config?: Partial<RulesConfig>; phase?: Phase; discard?: CardId[]; draw?: CardId[] | null; plays?: number; seat?: number }

/** A position laid out by hand. Cards nobody holds go to the draw pile, `draw` first; `draw: null` leaves them in the discard. */
export function table(seats: Seat[], o: Setup = {}): GameState {
  const s = structuredClone(createGame({ seed: 'table', players: seats.map((_, i) => ({ id: `u${i}`, name: `U${i}` })), config: { moneyToWin: 0, ...o.config }, now: T0 } as Parameters<typeof createGame>[0]));
  let n = 1;
  s.players.forEach((p, i) => {
    const x = seats[i]!;
    p.hand = [...(x.hand ?? [])];
    p.bank = [...(x.bank ?? [])];
    p.sets = (x.sets ?? []).map(([group, cards, house, hotel]) => ({ id: `s${n++}`, group, cards: [...cards], house: house ?? null, hotel: hotel ?? null }));
  });
  s.nextSetId = n;
  const used = new Set([...s.players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((x) => [...x.cards, x.house, x.hotel])]), ...(o.discard ?? []), ...(o.draw ?? [])]);
  const rest = deckOf(s.config.decks, s.config.without).map((c) => c.id).filter((c) => !used.has(c));
  s.discard = [...(o.discard ?? []), ...(o.draw === null ? rest : [])];
  s.drawPile = o.draw === null ? [] : [...(o.draw ?? []), ...rest];
  s.phase = o.phase ?? 'action';
  s.turn.drawn = s.phase !== 'awaitDraw';
  s.turn.playsUsed = o.plays ?? 0;
  s.turn.seat = o.seat ?? 0;
  expect(inspect(s)).toEqual([]);
  return s;
}

/** Plays a script. Every step is also checked by the referee, on a frozen input. */
export class Play {
  now = T0 + 1000;
  events: GameEvent[] = [];
  constructor(public s: GameState) {}
  do(action: Action, ms = 100): this {
    this.now += ms;
    const prev = deepFreeze(this.s);
    const r = applyAction(prev, action, { now: this.now });
    if (!r.ok) throw new Error(`${JSON.stringify(action)} was refused: ${r.code} ${r.detail ?? ''}`);
    expect(judge(prev, action, this.now)).toBeNull();
    expect(checkStep(prev, action, this.now, r.state, r.events)).toEqual([]);
    this.s = r.state;
    this.events = r.events;
    return this;
  }
  no(action: Action, ...codes: RejectCode[]): this {
    const before = JSON.stringify(this.s);
    const r = applyAction(deepFreeze(this.s), action, { now: this.now });
    expect(r.ok ? 'accepted' : r.code).toBeOneOf(codes);
    expect(judge(this.s, action, this.now)).not.toBeNull();
    expect(JSON.stringify(this.s)).toBe(before);
    return this;
  }
  /** Sets of a seat as `group:cards`, sorted. */
  sets(seat: number): string[] {
    return this.s.players[seat]!.sets.map((x) => `${x.group}:${[...x.cards].sort().join('+')}${x.house ? '+house' : ''}${x.hotel ? '+hotel' : ''}`).sort();
  }
  bank(seat: number): CardId[] { return [...this.s.players[seat]!.bank].sort(); }
  hand(seat: number): CardId[] { return [...this.s.players[seat]!.hand].sort(); }
  status(seat: number): string | undefined { return this.s.pending?.targets.find((t) => t.seat === seat)?.status; }
}
