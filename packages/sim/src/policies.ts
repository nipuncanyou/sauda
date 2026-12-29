import {
  GROUP_INFO, type CardId, type GameState, type Group, type PlayerAction, type PlayerState,
} from '@sauda/contracts';
import { bestPayment, cardOf, fullGroupsOf, isFull, payFault, payables, rentOf, reachable, sum, valueOf } from './model.js';
import type { Rng } from './rng.js';

export type PolicyName = 'random' | 'builder' | 'charger' | 'hoarder' | 'chaos';
export const POLICY_NAMES: readonly PolicyName[] = ['random', 'builder', 'charger', 'hoarder', 'chaos'];
type Legal = (s: GameState, seat: number) => PlayerAction[];

/** A legal payment that is not always the smallest one. */
export function randomPayment(p: PlayerState, due: number, s: GameState, rng: Rng): CardId[] {
  const min = bestPayment(p, due, s.config);
  if (rng.chance(0.3)) return min;
  const out: CardId[] = [];
  for (const c of rng.shuffle(payables(p))) {
    if (sum(out) >= due && !(s.config.allowOverpay && rng.chance(0.15))) break;
    out.push(c);
  }
  for (const set of p.sets) if (set.house && set.hotel && out.includes(set.house) && !out.includes(set.hotel)) out.push(set.hotel);
  return payFault(p, out, due, s.config) === null ? out : min;
}

/** How near a player's table is to winning: full groups first, then progress. */
function shape(sets: PlayerState['sets']): number {
  let n = fullGroupsOf(sets).length * 100;
  for (const s of sets) if (!isFull(s)) n += 10 * (s.cards.length / GROUP_INFO[s.group].size) ** 2;
  return n;
}
/** The table after a wild moves, near enough for scoring. */
function afterMove(sets: PlayerState['sets'], card: CardId, to: Group): PlayerState['sets'] {
  const out = sets.map((s) => ({ ...s, cards: s.cards.filter((c) => c !== card) }));
  const t = out.find((s) => s.group === to && s.cards.length < GROUP_INFO[to].size);
  if (t) t.cards.push(card);
  else out.push({ id: 's0', group: to, cards: [card], house: null, hotel: null });
  return out.filter((s) => s.cards.length);
}

function score(s: GameState, a: PlayerAction, name: PolicyName): number {
  const me = s.players[a.seat]!;
  const now = shape(me.sets);
  // Once no cards are left to draw, a hoarder that keeps waiting would wait for ever.
  const dry = s.drawPile.length === 0 && s.discard.length === 0;
  const taker = name === 'charger' ? 1.5 : 1;
  switch (a.type) {
    case 'draw': return 1000;
    case 'layProperty': {
      const gain = shape(afterMove(me.sets, a.card, a.group)) - now;
      if (name === 'hoarder') return gain > 50 ? 100 : me.hand.length > s.config.handLimit || dry ? 12 : -1;
      return 20 + gain + (name === 'charger' ? GROUP_INFO[a.group].rent[0]! : 0);
    }
    case 'moveWild': {
      const gain = shape(afterMove(me.sets, a.card, a.group)) - now;
      return gain > 50 ? 300 + gain : -1; // only when it completes a set, so it cannot go on for ever
    }
    case 'build': return 25;
    case 'moveBuildings': return -1;
    case 'chalo': return dry ? 1 : name !== 'hoarder' ? 60 : me.hand.length < s.config.handLimit ? 40 : 5; // on a dry pile it only draws itself back
    case 'kabza': return 200;
    case 'chori': case 'adlaBadli': {
      const g = s.players[a.target]!.sets.find((x) => x.cards.includes(a.take))!.group;
      const base = a.type === 'adlaBadli' ? me.sets.map((x) => ({ ...x, cards: x.cards.filter((c) => c !== a.give) })).filter((x) => x.cards.length) : me.sets;
      const gain = shape(afterMove(base, a.take, g)) - now;
      return gain > 0 ? (30 + gain) * (name === 'hoarder' ? 0.5 : 1) : -1;
    }
    case 'vasooli': return (35 + sum(payables(s.players[a.target]!)) / 10) * taker;
    case 'shagun': return 30 * taker;
    case 'rent': {
      const amount = rentOf(me.sets, a.group) * 2 ** a.doubles.length;
      const rich = a.target === null ? s.players.length - 1 : Math.min(1, sum(payables(s.players[a.target]!)) / amount);
      return (10 + amount * rich * 4 - a.doubles.length * 6) * taker;
    }
    case 'bank': {
      const c = cardOf(a.card);
      if (c.kind === 'action' && c.action === 'nahi') return me.hand.length > s.config.handLimit ? 1 : -1;
      return (c.kind === 'money' ? 15 : 3) + c.value + (name === 'hoarder' ? 20 : 0);
    }
    case 'extend': return -1;
    case 'endTurn': return 0;
    default: return -1;
  }
}

/** One decision for a seat that is being waited on. */
export function decide(name: PolicyName, s: GameState, seat: number, rng: Rng, legal: Legal): PlayerAction {
  const me = s.players[seat]!;
  const wild = name === 'random' || name === 'chaos';
  const mine = s.pending?.targets.find((t) => t.seat === seat);
  if (mine?.status === 'paying') {
    return { type: 'pay', seat, cards: wild ? randomPayment(me, mine.due, s, rng) : bestPayment(me, mine.due, s.config) };
  }
  if (s.phase === 'discard') {
    const n = me.hand.length - s.config.handLimit;
    const order = wild ? rng.shuffle(me.hand) : [...me.hand].sort((a, b) => valueOf(a) - valueOf(b));
    return { type: 'discard', seat, cards: order.slice(0, n) };
  }
  const options = legal(s, seat);
  if (!options.length) throw new Error(`no legal action for seat ${seat} in ${s.phase}`);
  if (wild) return rng.pick(options);
  if (s.pending) {
    const nahis = options.filter((a) => a.type === 'nahi');
    const e = s.pending.effect;
    const worth = e.type === 'charge' ? Math.min(e.amount, sum(reachable(me, e.amount, s.config))) >= 4 : true;
    if (nahis.length && worth && rng.chance(0.85)) return rng.pick(nahis);
    return options.find((a) => a.type === 'accept') ?? options[0]!;
  }
  let best = options[0]!;
  let top = -Infinity;
  for (const a of options) {
    const v = score(s, a, name) + rng.next() * 0.5;
    if (v > top) { top = v; best = a; }
  }
  return top < 0 ? options.find((a) => a.type === 'endTurn') ?? best : best;
}
