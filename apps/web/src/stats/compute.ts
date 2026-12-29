import { card, GROUP_INFO, type CardId, type GameEvent, type Group, type PlayerState } from '@sauda/contracts';
import { fullGroups, replay } from '@sauda/rules';
import type { FinishedGame } from '../table/types.js';

/** Every number is a view over the replayed log. Nothing here is ever stored. */

export interface PlayerStats {
  seat: number;
  name: string;
  won: boolean;
  /** 1 is the winner. The rest by full sets, then value on the table, then cities, then seat. */
  place: number;
  setsCompleted: number;
  rentCollected: number;
  rentPaid: number;
  cardsStolen: number;
  setsStolen: number;
  nahiPlayed: number;
  nahiTaken: number;
  /** The largest single charge faced in a game this player got through. */
  biggestCharge: number;
  turns: number;
  heldSets: Group[];
  heldValue: number;
}
export interface GameStats {
  winner: number;
  turns: number;
  minutes: number;
  players: PlayerStats[];
  log: GameEvent[];
  final: PlayerState[];
}

export const tableValue = (p: Pick<PlayerState, 'bank' | 'sets'>): number => {
  const ids: (CardId | null)[] = [...p.bank, ...p.sets.flatMap((s) => [...s.cards, s.house, s.hotel])];
  return ids.reduce((n, id) => n + (id ? card(id).value : 0), 0);
};

export function statsOf(game: FinishedGame): GameStats {
  const end = replay(game.record);
  const n = end.players.length;
  const players = end.players.map((p, seat): PlayerStats => ({
    seat, name: game.players[seat]?.name || p.name, won: seat === end.winner, place: 0, setsCompleted: 0, rentCollected: 0, rentPaid: 0,
    cardsStolen: 0, setsStolen: 0, nahiPlayed: 0, nahiTaken: 0, biggestCharge: 0, turns: 0, heldSets: fullGroups(p), heldValue: tableValue(p),
  }));
  // A payment does not say what it was for; the last charge between the two does.
  const reason = new Map<string, string>();
  for (const e of end.log) {
    if (e.type === 'setCompleted') players[e.seat]!.setsCompleted++;
    else if (e.type === 'turnStarted') players[e.seat]!.turns++;
    else if (e.type === 'charged') {
      reason.set(`${e.seat}-${e.by}`, e.reason);
      players[e.seat]!.biggestCharge = Math.max(players[e.seat]!.biggestCharge, e.amount);
    } else if (e.type === 'paid' && reason.get(`${e.seat}-${e.to}`) === 'rent') {
      players[e.seat]!.rentPaid += e.total;
      players[e.to]!.rentCollected += e.total;
    } else if (e.type === 'stole' || e.type === 'swapped') players[e.seat]!.cardsStolen++;
    else if (e.type === 'tookSet') players[e.seat]!.setsStolen++;
    else if (e.type === 'nahi') { players[e.seat]!.nahiPlayed++; players[e.against]!.nahiTaken++; }
  }
  const cities = (seat: number) => end.players[seat]!.sets.reduce((k, s) => k + s.cards.length, 0);
  [...players].sort((a, b) => Number(b.won) - Number(a.won) || b.heldSets.length - a.heldSets.length || b.heldValue - a.heldValue || cities(b.seat) - cities(a.seat) || a.seat - b.seat)
    .forEach((p, i) => { p.place = i + 1; });
  const last = end.log.at(-1)?.at ?? game.record.startedAt;
  return { winner: end.winner ?? 0, turns: end.turn.number, minutes: Math.max(1, Math.round((last - game.record.startedAt) / 60000)), players: players.slice(0, n), log: end.log, final: end.players };
}

export interface HeadToHead { key: string; name: string; games: number; wins: number; losses: number; took: number; gave: number; stole: number; lost: number }
export interface Lifetime {
  games: number;
  wins: number;
  averagePlace: number;
  bestStreak: number;
  favourite: Group | null;
  /** Who has charged you the most, and how much. */
  nemesis: { name: string; amount: number } | null;
  pairs: HeadToHead[];
}

/** The server's keys for computer players, and the ones older practice games were saved with. */
export const isBot = (key: string) => /^bot[:-]/.test(key);

/** Oldest game first. */
export function lifetimeOf(games: readonly FinishedGame[]): Lifetime {
  const pairs = new Map<string, HeadToHead>();
  const groups = new Map<Group, number>();
  let wins = 0; let places = 0; let run = 0; let bestStreak = 0;
  for (const g of games) {
    const s = statsOf(g);
    const me = s.players[g.you]!;
    places += me.place;
    run = me.won ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
    if (me.won) { wins++; for (const x of me.heldSets) groups.set(x, (groups.get(x) ?? 0) + 1); }
    s.players.forEach((p) => {
      if (p.seat === g.you) return;
      const { key, name } = g.players[p.seat]!;
      if (isBot(key)) return; // the game counts, but the computer is nobody's rival
      const h = pairs.get(key) ?? { key, name, games: 0, wins: 0, losses: 0, took: 0, gave: 0, stole: 0, lost: 0 };
      h.name = name;
      h.games++;
      if (me.won) h.wins++; else if (p.won) h.losses++;
      for (const e of s.log) {
        if (e.type === 'paid' && e.seat === p.seat && e.to === g.you) h.took += e.total;
        else if (e.type === 'paid' && e.seat === g.you && e.to === p.seat) h.gave += e.total;
        else if ((e.type === 'stole' || e.type === 'tookSet') && e.seat === g.you && e.from === p.seat) h.stole++;
        else if ((e.type === 'stole' || e.type === 'tookSet') && e.seat === p.seat && e.from === g.you) h.lost++;
      }
      pairs.set(key, h);
    });
  }
  const top = <T,>(xs: T[], by: (x: T) => number): T | null => xs.reduce<T | null>((a, b) => (a === null || by(b) > by(a) ? b : a), null);
  // What you really paid them, not what they asked for.
  const nemesis = top([...pairs.values()], (h) => h.gave);
  return {
    games: games.length, wins, averagePlace: games.length ? places / games.length : 0, bestStreak,
    favourite: top([...groups], ([, k]) => k)?.[0] ?? null,
    nemesis: nemesis && nemesis.gave > 0 ? { name: nemesis.name, amount: nemesis.gave } : null,
    pairs: [...pairs.values()].sort((a, b) => b.games - a.games || b.wins - a.wins),
  };
}
export const groupLabel = (g: Group) => GROUP_INFO[g].label;
