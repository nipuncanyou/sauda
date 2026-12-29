import {
  card,
  type CardId, type GameState, type PlayerState, type RejectCode, type RulesConfig,
} from '@sauda/contracts';
import { addToSets, changeSets, setHolding, takeFromSets } from './sets.js';
import { byId } from './turn.js';
import { emit, own, remove, type Tx } from './tx.js';

const isAnyWild = (id: CardId) => {
  const c = card(id);
  return c.kind === 'wild' && c.any;
};
const sum = (ids: readonly CardId[]) => ids.reduce((n, id) => n + card(id).value, 0);

/** Everything a player could give. Never the hand; never an any-group wild. */
function payable(player: PlayerState): CardId[] {
  const ids = player.bank.slice();
  for (const set of player.sets) {
    ids.push(...set.cards.filter((id) => !isAnyWild(id)));
    if (set.house) ids.push(set.house);
    if (set.hotel) ids.push(set.hotel);
  }
  return ids;
}

/** What the player must give when there is no choice to make, or null when there is one. */
export function forcedPayment(player: PlayerState, due: number, config: RulesConfig): CardId[] | null {
  const ids = payable(player);
  const total = sum(ids);
  if (total > due) return null;
  if (total < due && config.anyWildPays) ids.push(...player.sets.flatMap((s) => s.cards.filter(isAnyWild)));
  return ids;
}

/** Moves the cards across. The caller marks the target settled. */
export function transfer(tx: Tx, from: number, to: number, due: number, ids: readonly CardId[], auto: boolean): void {
  changeSets(tx, [from, to], () => {
    const payer = own(tx, from);
    const receiver = own(tx, to);
    for (const id of ids) {
      if (setHolding(payer, id)) {
        addToSets(tx, receiver, id, takeFromSets(payer, id));
        continue;
      }
      const built = payer.sets.find((s) => s.house === id || s.hotel === id);
      if (built?.house === id) built.house = null;
      else if (built) built.hotel = null;
      else remove(payer.bank, id);
      receiver.bank.push(id);
    }
    emit(tx, { type: 'paid', seat: from, to, due, total: sum(ids), cards: [...ids], auto });
  });
}

export function checkPayment(player: PlayerState, due: number, ids: readonly CardId[], config: RulesConfig): RejectCode | null {
  if (new Set(ids).size !== ids.length) return 'duplicateCard';
  const onTable = (id: CardId) =>
    player.bank.includes(id) || player.sets.some((s) => s.cards.includes(id) || s.house === id || s.hotel === id);
  if (!ids.every(onTable)) return 'cardNotYours';
  if (ids.some(isAnyWild)) return 'cardHasNoValue';
  if (player.sets.some((s) => s.house && s.hotel && ids.includes(s.house) && !ids.includes(s.hotel))) return 'hotelNeedsHouse';
  const total = sum(ids);
  if (total < due) return 'underpay';
  if (!config.allowOverpay && ids.some((id) => total - card(id).value >= due)) return 'overpay';
  return null;
}

/**
 * The cheapest way to reach `due` with `forced` already given: lowest total, then fewest
 * cards, then earliest ids. least[i][t] is the fewest cards from items[i..] worth exactly t.
 */
function cheapest(items: readonly CardId[], forced: readonly CardId[], due: number): CardId[] | null {
  const ids = items.toSorted(byId);
  const need = Math.max(0, due - sum(forced));
  const cap = need + 10; // dropping any spare card keeps the overshoot below the dearest card
  const least: number[][] = [];
  least[ids.length] = Array.from({ length: cap + 1 }, (_, t) => (t === 0 ? 0 : Infinity));
  for (let i = ids.length - 1; i >= 0; i--) {
    const after = least[i + 1]!;
    const value = card(ids[i]!).value;
    least[i] = after.map((n, t) => (t >= value ? Math.min(n, after[t - value]! + 1) : n));
  }
  let left = least[0]!.findIndex((n, t) => t >= need && n < Infinity);
  if (left < 0) return null;
  const picked = [...forced];
  ids.forEach((id, i) => {
    const value = card(id).value;
    if (left >= value && least[i + 1]![left - value]! + 1 === least[i]![left]) {
      picked.push(id);
      left -= value;
    }
  });
  return picked.sort(byId);
}

/** The payment used by the clock and by the "cover exactly" button. Null unless this seat is paying. */
export function suggestPayment(state: GameState, seat: number): CardId[] | null {
  const target = state.pending?.targets.find((t) => t.seat === seat && t.status === 'paying');
  if (!target) return null;
  const player = state.players[seat]!;
  const { due } = target;
  const inBank = new Set(player.bank);

  // A house under a hotel can only leave with it. Try each way of sending such pairs (two hotels in each deck, so at most 64 ways with three).
  const pairs = player.sets.filter((s) => s.house && s.hotel).map((s) => [s.house!, s.hotel!]);
  const houses = new Set(pairs.map((p) => p[0]!));
  const free = payable(player).filter((id) => !houses.has(id));
  const options = [cheapest(player.bank, [], due)];
  for (let mask = 0; mask < 1 << pairs.length; mask++) {
    const forced = pairs.filter((_, i) => mask & (1 << i)).flat();
    options.push(cheapest(free.filter((id) => !forced.includes(id)), forced, due));
  }
  const offTable = (ids: CardId[]) => Number(ids.some((id) => !inBank.has(id)));
  return options
    .filter((ids) => ids !== null)
    .sort((a, b) =>
      sum(a) - sum(b) || offTable(a) - offTable(b) || a.length - b.length || byId(a.join(), b.join()))[0]!;
}
