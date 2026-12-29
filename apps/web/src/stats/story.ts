import { card } from '@sauda/contracts';
import type { GameStats, PlayerStats } from './compute.js';

/** Crore in every bank after each turn: money[turn][seat]. Read from the log, so it needs nothing kept. */
export function moneyByTurn(s: Pick<GameStats, 'log' | 'players'>): number[][] {
  const banks = s.players.map(() => new Set<string>());
  const worth = () => banks.map((b) => [...b].reduce((n, id) => n + card(id).value, 0));
  const out: number[][] = [];
  for (const e of s.log) {
    if (e.type === 'turnStarted') out.push(worth());
    else if (e.type === 'banked' && e.card) banks[e.seat]!.add(e.card);
    else if (e.type === 'paid') {
      for (const id of e.cards) {
        const { kind } = card(id);
        if (kind === 'property' || kind === 'wild') continue;
        banks[e.seat]!.delete(id);
        banks[e.to]!.add(id);
      }
    }
  }
  out.push(worth());
  return out;
}

export interface Title { title: string; why: string }
type Claim = { title: string; score: (p: PlayerStats) => number; least: number; why: (p: PlayerStats) => string };
const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The rarer the feat, the earlier it is given out. */
const CLAIMS: Claim[] = [
  { title: 'Set stealer', score: (p) => p.setsStolen, least: 1, why: (p) => `Stole ${s(p.setsStolen, 'whole set')}` },
  { title: 'Rent collector', score: (p) => p.rentCollected, least: 6, why: (p) => `Collected ${p.rentCollected} crore in rent` },
  { title: 'Property thief', score: (p) => p.cardsStolen, least: 2, why: (p) => `Took ${s(p.cardsStolen, 'property', 'properties')} from others` },
  { title: 'Never takes no', score: (p) => p.nahiPlayed, least: 2, why: (p) => `Said no ${s(p.nahiPlayed, 'time')}` },
  { title: 'Everyone\u2019s ATM', score: (p) => p.rentPaid, least: 6, why: (p) => `Paid ${p.rentPaid} crore in rent` },
  { title: 'The builder', score: (p) => p.setsCompleted, least: 2, why: (p) => `Completed ${s(p.setsCompleted, 'set')}` },
  { title: 'Told no', score: (p) => p.nahiTaken, least: 1, why: (p) => `Was told no ${s(p.nahiTaken, 'time')}` },
  { title: 'The saver', score: (p) => p.heldValue, least: 8, why: (p) => `Ended with ${p.heldValue} crore on the table` },
];

/** One title each, no two the same. Whoever did the most of something gets it, and nobody is left out. */
export function titles(players: readonly PlayerStats[]): Title[] {
  const got = new Map<number, Title>();
  for (const c of CLAIMS) {
    const open = players.filter((p) => !got.has(p.seat));
    const best = open.reduce<PlayerStats | null>((a, p) => (!a || c.score(p) > c.score(a) ? p : a), null);
    // Only the true record holder, not the best of whoever is left.
    if (best && c.score(best) >= c.least && players.every((p) => c.score(p) <= c.score(best))) got.set(best.seat, { title: c.title, why: c.why(best) });
  }
  return players.map((p) => got.get(p.seat) ?? { title: 'Good sport', why: `Played ${s(p.turns, 'turn')} and never gave up` });
}
