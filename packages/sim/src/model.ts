/**
 * The referee's own reading of the board rules, written from docs/rulings.md and the brief.
 * Nothing here may import from @sauda/rules.
 */
import {
  CARDS, GROUP_INFO, HOTEL_RENT, HOUSE_RENT,
  type Card, type CardId, type GameState, type Group, type PlayerState, type RulesConfig,
} from '@sauda/contracts';

export interface MSet { id: string | null; n: number; group: Group; cards: CardId[]; house: CardId | null; hotel: CardId | null }
export interface MPlayer { hand: CardId[]; bank: CardId[]; sets: MSet[] }
type SetLike = Pick<MSet, 'group' | 'cards' | 'house' | 'hotel'>;
type Holder = { bank: readonly CardId[]; sets: readonly SetLike[] };

export const cardOf = (id: CardId): Card => {
  const c = CARDS[id];
  if (!c) throw new Error(`referee: unknown card ${id}`);
  return c;
};
export const valueOf = (id: CardId): number => cardOf(id).value;
export const sum = (ids: readonly CardId[]): number => ids.reduce((t, id) => t + valueOf(id), 0);
export const isFull = (s: SetLike): boolean => s.cards.length === GROUP_INFO[s.group].size;
export const isAnyWild = (id: CardId): boolean => { const c = cardOf(id); return c.kind === 'wild' && c.any; };

export function toModel(p: PlayerState): MPlayer {
  return {
    hand: p.hand.slice(), bank: p.bank.slice(),
    sets: p.sets.map((s) => ({ id: s.id, n: Number(s.id.slice(1)), group: s.group, cards: s.cards.slice(), house: s.house, hotel: s.hotel })),
  };
}

export function fullGroupsOf(sets: readonly SetLike[]): Group[] {
  return [...new Set(sets.filter(isFull).map((s) => s.group))];
}

/** Rulings C, "Rent". 0 when the player holds no card of the group. */
export function rentOf(sets: readonly SetLike[], group: Group): number {
  let best = 0;
  for (const s of sets) {
    if (s.group !== group || s.cards.length === 0) continue;
    let r = GROUP_INFO[group].rent[s.cards.length - 1] ?? 0;
    if (isFull(s)) r += (s.house ? HOUSE_RENT : 0) + (s.hotel ? HOTEL_RENT : 0);
    if (r > best) best = r;
  }
  return best;
}

const better = (a: MSet, b: MSet): number =>
  Number(Boolean(b.house)) - Number(Boolean(a.house)) || b.cards.length - a.cards.length || a.n - b.n;

/** Rulings C, "Set layout". */
export function normalise(p: MPlayer): void {
  for (const group of new Set(p.sets.map((s) => s.group))) {
    for (;;) {
      const part = p.sets.filter((s) => s.group === group && !isFull(s)).sort(better);
      const best = part[0];
      const worst = part.slice(1).filter((s) => s.cards.length > 0).pop();
      if (!best || !worst) break;
      const move = worst.cards.find((c) => cardOf(c).kind === 'property') ?? worst.cards[0]!;
      worst.cards.splice(worst.cards.indexOf(move), 1);
      best.cards.push(move);
      p.sets = p.sets.filter((s) => s.cards.length > 0 || s.house || s.hotel);
    }
  }
  p.sets = p.sets.filter((s) => s.cards.length > 0 || s.house || s.hotel);
}

export function addProperty(p: MPlayer, card: CardId, group: Group, freshN: () => number): void {
  const part = p.sets.filter((s) => s.group === group && !isFull(s)).sort(better)[0];
  if (part) part.cards.push(card);
  else p.sets.push({ id: null, n: freshN(), group, cards: [card], house: null, hotel: null });
}

/** Everything a debtor may be made to give, any-group wilds left out. */
export function payables(p: Holder): CardId[] {
  const out = [...p.bank];
  for (const s of p.sets) {
    for (const c of s.cards) if (!isAnyWild(c)) out.push(c);
    if (s.house) out.push(s.house);
    if (s.hotel) out.push(s.hotel);
  }
  return out;
}
export const anyWildsOf = (p: Holder): CardId[] => p.sets.flatMap((s) => s.cards.filter(isAnyWild));

/** All a debtor can hand over under this config when the debt is `due`. */
export function reachable(p: Holder, due: number, config: RulesConfig): CardId[] {
  const base = payables(p);
  return config.anyWildPays && sum(base) < due ? [...base, ...anyWildsOf(p)] : base;
}
/** True when the engine must take everything without asking. */
export const forced = (p: Holder, due: number): boolean => sum(payables(p)) <= due;

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Rulings C, "Automatic payment on timeout": lowest covering total, then bank only, then fewest
 * cards, then card ids in order. Exact, by dynamic programming over (sum, count).
 */
export function bestPayment(p: Holder, due: number, config: RulesConfig): CardId[] {
  const all = reachable(p, due, config);
  if (sum(payables(p)) <= due) return [...all].sort(byId);
  const solve = (free: CardId[], given: CardId[]): { total: number; cards: CardId[] } | null => {
    const items = [...free].sort(byId);
    const base = sum(given);
    const maxSum = sum(items);
    const W = maxSum + 1;
    // fewest[i * W + s] = fewest of items[i..] that add to s
    const fewest = new Int16Array((items.length + 1) * W).fill(999);
    fewest[items.length * W] = 0;
    for (let i = items.length - 1; i >= 0; i--) {
      const v = valueOf(items[i]!);
      for (let s = 0; s < W; s++) {
        const skip = fewest[(i + 1) * W + s]!;
        const take = s >= v ? fewest[(i + 1) * W + s - v]! + 1 : 999;
        fewest[i * W + s] = Math.min(skip, take);
      }
    }
    let s = Math.max(0, due - base);
    while (s < W && fewest[s]! >= 999) s++;
    if (s >= W) return null;
    const total = base + s;
    const cards = [...given];
    let left = fewest[s]!;
    for (let i = 0; i < items.length && left > 0; i++) {
      const v = valueOf(items[i]!);
      if (s >= v && fewest[(i + 1) * W + s - v]! === left - 1) { cards.push(items[i]!); s -= v; left--; }
    }
    return { total, cards: cards.sort(byId) };
  };
  // A house under a hotel cannot go alone, so each hotel is decided first.
  const both = p.sets.filter((s) => s.house && s.hotel);
  const tied = new Set(both.map((s) => s.house!));
  const hotels = new Set(both.map((s) => s.hotel!));
  let best: { total: number; cards: CardId[] } | null = null;
  for (let mask = 0; mask < 1 << both.length; mask++) {
    const given = both.filter((_, i) => mask & (1 << i)).map((s) => s.hotel!);
    const freeHouses = both.filter((_, i) => mask & (1 << i)).map((s) => s.house!);
    const free = [...payables(p).filter((c) => !tied.has(c) && !hotels.has(c)), ...freeHouses];
    const r = solve(free, given);
    if (!r) continue;
    if (!best || r.total < best.total || (r.total === best.total
      && (r.cards.length - best.cards.length || byId(r.cards.join(), best.cards.join())) < 0)) best = r;
  }
  const bank = sum(p.bank) >= due ? solve([...p.bank], []) : null;
  if (bank && best && bank.total === best.total) return bank.cards;
  return best!.cards;
}

/** Rulings R15: most full groups, then most value on the table, then most property cards, then lowest seat. */
export function tiebreak(players: readonly Holder[]): number {
  const rank = players.map((p, seat) => [
    fullGroupsOf(p.sets).length,
    sum(p.bank) + p.sets.reduce((t, s) => t + sum(s.cards) + (s.house ? valueOf(s.house) : 0) + (s.hotel ? valueOf(s.hotel) : 0), 0),
    p.sets.reduce((t, s) => t + s.cards.length, 0),
    -seat,
  ]);
  let best = 0;
  rank.forEach((r, i) => {
    const k = r.findIndex((v, j) => v !== rank[best]![j]);
    if (k >= 0 && r[k]! > rank[best]![k]!) best = i;
  });
  return best;
}

export type PayFault = 'duplicate' | 'notPayable' | 'hotelStays' | 'underpay' | 'overpay' | 'anyWild';
/** Rulings C, "Payment", as a yes or no on one set of cards. */
export function payFault(p: Holder, cards: readonly CardId[], due: number, config: RulesConfig): PayFault | null {
  if (new Set(cards).size !== cards.length) return 'duplicate';
  const base = new Set(payables(p));
  const wilds = new Set(anyWildsOf(p));
  const short = sum([...base]) < due;
  for (const c of cards) {
    if (wilds.has(c)) { if (!config.anyWildPays || !short) return 'anyWild'; } else if (!base.has(c)) return 'notPayable';
  }
  for (const s of p.sets) {
    if (s.house && s.hotel && cards.includes(s.house) && !cards.includes(s.hotel)) return 'hotelStays';
  }
  const total = sum(cards);
  if (total < due) return cards.length === reachable(p, due, config).length ? null : 'underpay';
  if (!config.allowOverpay && cards.some((c) => total - valueOf(c) >= due)) return 'overpay';
  return null;
}

/** Rulings C, "Turn timeout": lowest bank value first, then card id, any-group wilds last of all. */
export function autoDiscard(hand: readonly CardId[], limit: number): CardId[] {
  return [...hand].sort((a, b) => Number(isAnyWild(a)) - Number(isAnyWild(b)) || valueOf(a) - valueOf(b) || byId(a, b)).slice(0, Math.max(0, hand.length - limit));
}

/** When a wait on `seat` ends, counting absence. */
export function effective(state: GameState, seat: number, deadline: number | null): number | null {
  if (deadline === null) return null;
  const p = state.players[seat]!;
  return p.connected || p.disconnectedAt === null ? deadline : Math.min(deadline, p.disconnectedAt + state.config.afkSeconds * 1000);
}

/** Who is being waited on, and until when. */
export function waits(state: GameState): { seat: number; until: number }[] {
  if (state.phase === 'over') return [];
  if (!state.pending) return [{ seat: state.turn.seat, until: effective(state, state.turn.seat, state.turn.deadline) ?? NaN }];
  const out: { seat: number; until: number }[] = [];
  for (const t of state.pending.targets) {
    const seat = t.status === 'countered' ? state.pending.source
      : t.status === 'deciding' || t.status === 'paying' ? t.seat : null;
    if (seat !== null) out.push({ seat, until: effective(state, seat, t.deadline) ?? NaN });
  }
  return out;
}
