import {
  card, GROUP_INFO, GROUPS, HOTEL_RENT, HOUSE_RENT,
  type CardId, type GameState, type Group, type PlayerState, type SetState,
} from '@sauda/contracts';
import { emit, own, remove, type Tx } from './tx.js';
import { checkWin } from './win.js';

export const isFull = (set: SetState): boolean => set.cards.length === GROUP_INFO[set.group].size;

/** Groups in which the player holds at least one full set. */
export const fullGroups = (player: PlayerState): Group[] =>
  GROUPS.filter((g) => player.sets.some((s) => s.group === g && isFull(s)));

export const setHolding = (player: PlayerState, id: CardId): SetState | undefined =>
  player.sets.find((s) => s.cards.includes(id));

export const setById = (player: PlayerState, id: string): SetState | undefined =>
  player.sets.find((s) => s.id === id);

export function rentFor(state: GameState, seat: number, group: Group): number {
  let best = 0;
  for (const set of state.players[seat]?.sets ?? []) {
    if (set.group !== group || set.cards.length === 0) continue;
    let rent = GROUP_INFO[group].rent[set.cards.length - 1]!;
    if (isFull(set)) rent += (set.house ? HOUSE_RENT : 0) + (set.hotel ? HOTEL_RENT : 0);
    best = Math.max(best, rent);
  }
  return best;
}

const idNumber = (set: SetState) => Number(set.id.slice(1));

/** Part sets of one group, the one that cards gather in first (rulings C, set layout). */
function partSets(player: PlayerState, group: Group): SetState[] {
  return player.sets
    .filter((s) => s.group === group && !isFull(s))
    .sort((a, b) =>
      Number(b.house !== null) - Number(a.house !== null) || b.cards.length - a.cards.length || idNumber(a) - idNumber(b));
}

function normalise(player: PlayerState): void {
  for (const group of new Set(player.sets.map((s) => s.group))) {
    for (;;) {
      const parts = partSets(player, group);
      // A set may be empty but for its house, so the worst set with cards is not always the last.
      const from = parts.findLast((s) => s.cards.length > 0);
      if (!from || from === parts[0]) break;
      const next = from.cards.find((id) => card(id).kind === 'property') ?? from.cards[0]!;
      remove(from.cards, next);
      parts[0]!.cards.push(next);
    }
  }
  player.sets = player.sets.filter((s) => s.cards.length > 0 || s.house !== null);
}

export function addToSets(tx: Tx, player: PlayerState, id: CardId, group: Group): void {
  const part = partSets(player, group)[0];
  if (part) part.cards.push(id);
  else player.sets.push({ id: `s${tx.s.nextSetId++}`, group, cards: [id], house: null, hotel: null });
}

/** Takes a card off the table and returns the group it counted as. */
export function takeFromSets(player: PlayerState, id: CardId): Group {
  const set = setHolding(player, id)!;
  remove(set.cards, id);
  return set.group;
}

const countFull = (player: PlayerState, group: Group) =>
  player.sets.reduce((n, s) => n + Number(s.group === group && isFull(s)), 0);

/**
 * Every change to anyone's sets goes through here: make the change, tidy the sets,
 * report sets completed or broken, then look for a winner.
 */
export function changeSets(tx: Tx, seats: readonly number[], change: () => void): void {
  const before = seats.map((seat) => GROUPS.map((g) => countFull(own(tx, seat), g)));
  change();
  seats.forEach((seat, i) => {
    const player = own(tx, seat);
    normalise(player);
    GROUPS.forEach((group, g) => {
      const diff = countFull(player, group) - before[i]![g]!;
      if (diff > 0) emit(tx, { type: 'setCompleted', seat, group });
      if (diff < 0) emit(tx, { type: 'setBroken', seat, group });
    });
  });
  checkWin(tx);
}
