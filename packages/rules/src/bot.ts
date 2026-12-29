import {
  card, GROUP_INFO,
  type CardId, type GameState, type Group, type PlayerAction, type PlayerState, type SetState, type StateView,
} from '@sauda/contracts';
import type { Dice } from './dice.js';
import { legalActions } from './legal.js';
import { suggestPayment } from './payment.js';
import { fullGroups, rentFor } from './sets.js';
import { bankTotal } from './win.js';

/** Bots choose among legalActions. What follows is taste, not rules. */

const worth = (id: CardId) => card(id).value;
const full = (s: Pick<SetState, 'cards' | 'group'>) => s.cards.length >= GROUP_INFO[s.group].size;
type Loose = Pick<SetState, 'cards' | 'group'>;

/** How close a table is to winning. */
function shape(sets: readonly Loose[]): number {
  const done = new Set(sets.filter(full).map((s) => s.group)).size;
  return done * 100 + sets.filter((s) => !full(s)).reduce((n, s) => n + 12 * (s.cards.length / GROUP_INFO[s.group].size) ** 2, 0);
}
function withCard(sets: readonly Loose[], id: CardId, group: Group): Loose[] {
  const out = sets.map((s) => ({ group: s.group, cards: s.cards.filter((c) => c !== id) })).filter((s) => s.cards.length);
  const home = out.find((s) => s.group === group && !full(s));
  if (home) home.cards = [...home.cards, id];
  else out.push({ group, cards: [id] });
  return out;
}
/**
 * What everybody at the table can count but a cut-down state cannot show: the cards left in the
 * pile, and how many lie in each bank, open or not.
 */
export interface Counts { draw: number; banks: readonly number[] }
const countsOf = (s: GameState): Counts => ({ draw: s.drawPile.length, banks: s.players.map((p) => p.bank.length) });
export const countsFrom = (view: StateView): Counts => ({ draw: view.drawCount, banks: view.players.map((p) => p.bankCount) });
/** A guess for each bank card this bot cannot see. */
const UNSEEN = 2;

const wealth = (p: PlayerState, { banks }: Counts) =>
  p.bank.reduce((n, id) => n + worth(id), 0) + UNSEEN * Math.max(0, banks[p.seat]! - p.bank.length) + p.sets.reduce((n, s) => n + s.cards.reduce((m, id) => m + worth(id), 0), 0);
const threat = (p: PlayerState, counts: Counts) => fullGroups(p).length * 6 + Math.min(wealth(p, counts), 20) / 5;

/** Below zero: never worth doing. */
function score(s: GameState, a: PlayerAction, counts: Counts): number {
  const me = s.players[a.seat]!;
  const now = shape(me.sets);
  const dry = counts.draw + s.discard.length === 0;
  switch (a.type) {
    case 'draw': return 1000;
    case 'layProperty': return 30 + shape(withCard(me.sets, a.card, a.group)) - now;
    case 'moveWild': {
      const gain = shape(withCard(me.sets, a.card, a.group)) - now;
      return gain > 50 ? 300 : -1;
    }
    case 'build': return 28;
    case 'chalo': return dry ? 1 : 60;
    case 'kabza': return 220 + threat(s.players[a.target]!, counts);
    case 'chori':
    case 'adlaBadli': {
      const from = s.players[a.target]!;
      const group = from.sets.find((x) => x.cards.includes(a.take))!.group;
      const base = a.type === 'adlaBadli'
        ? me.sets.map((x) => ({ group: x.group, cards: x.cards.filter((c) => c !== a.give) })).filter((x) => x.cards.length)
        : me.sets;
      const gain = shape(withCard(base, a.take, group)) - now;
      return gain > 0 ? 34 + gain + threat(from, counts) / 4 : -1;
    }
    case 'vasooli': return 32 + Math.min(5, wealth(s.players[a.target]!, counts)) * 2 + threat(s.players[a.target]!, counts) / 4;
    case 'shagun': return 31;
    case 'rent': {
      const amount = rentFor(s, a.seat, a.group) * 2 ** a.doubles.length;
      const payers = a.target === null ? s.players.filter((p) => p.seat !== a.seat) : [s.players[a.target]!];
      const take = payers.reduce((n, p) => n + Math.min(amount, wealth(p, counts)), 0);
      return take < 2 ? 2 : 10 + take * 4 - a.doubles.length * 9 + (a.target === null ? 0 : threat(payers[0]!, counts) / 4);
    }
    case 'bank': {
      const c = card(a.card);
      const short = (s.config.moneyToWin ?? 0) - bankTotal(me);
      const done = fullGroups(me).length;
      if (short > 0 && done >= s.config.setsToWin) return (c.value >= short ? 500 : 45) + c.value;
      if (c.kind === 'money') return 18 + c.value;
      if (c.kind === 'action' && c.action === 'nahi') return -1;
      const poor = me.bank.reduce((n, id) => n + worth(id), 0) < 4;
      return (poor ? 12 : 4) + (short > 0 && done >= s.config.setsToWin - 1 ? 14 : 0) + c.value - (c.kind === 'action' && ['kabza', 'doGuna'].includes(c.action) ? 6 : 0);
    }
    case 'endTurn': return me.hand.length > s.config.handLimit ? 0 : 3;
    default: return -1;
  }
}

/**
 * One decision for a bot the table is waiting on, or null when it is not. A state made by
 * stateFromView has lost the public counts, so pass them from the view.
 */
export function decide(s: GameState, seat: number, dice: Dice, counts: Counts = countsOf(s)): PlayerAction | null {
  const options = legalActions(s, seat);
  if (!options.length) return null;
  const me = s.players[seat]!;
  if (s.phase === 'payment') {
    const cards = suggestPayment(s, seat);
    return cards ? { type: 'pay', seat, cards } : null;
  }
  if (s.phase === 'discard') {
    const keep = (id: CardId) => {
      const c = card(id);
      return c.kind === 'wild' && c.any ? 99 : c.kind === 'action' && c.action === 'nahi' ? 20 : c.kind === 'property' || c.kind === 'wild' ? 10 + c.value : c.value;
    };
    return { type: 'discard', seat, cards: me.hand.toSorted((a, b) => keep(a) - keep(b)).slice(0, me.hand.length - s.config.handLimit) };
  }
  if (s.pending) {
    const say = options.filter((a) => a.type === 'nahi');
    const e = s.pending.effect;
    const hurts = e.type !== 'charge' || e.amount >= 4 || wealth(me, counts) <= e.amount;
    return (say.length && hurts && dice.next() < 0.85 ? say[0] : options.find((a) => a.type === 'accept')) ?? options[0]!;
  }
  let best = options.find((a) => a.type === 'endTurn') ?? options[0]!;
  let top = -Infinity;
  for (const a of options) {
    const plain = score(s, a, counts);
    if (plain < 0) continue;
    const v = plain + dice.next() * 2;
    if (v > top) [top, best] = [v, a];
  }
  return best;
}
