import type { CardId, GameEvent, GameState, PlayerState } from '@sauda/contracts';

/**
 * One action being applied. `s` is our own shallow copy of the state. Players and piles
 * inside it still belong to the caller until `own` or `ownPiles` has copied them.
 */
export interface Tx {
  s: GameState;
  now: number;
  events: GameEvent[];
  owned: Set<number>;
  pilesOwned: boolean;
}

export function begin(state: GameState, now: number): Tx {
  const { pending } = state;
  const s: GameState = {
    ...state,
    players: state.players.slice(),
    turn: { ...state.turn },
    pending: pending && { ...pending, targets: pending.targets.map((t) => ({ ...t })) },
  };
  return { s, now, events: [], owned: new Set(), pilesOwned: false };
}

export function finish(tx: Tx): GameState {
  tx.s.version += 1;
  tx.s.log = tx.s.log.concat(tx.events);
  return tx.s;
}

/** The player at `seat`, safe to change. */
export function own(tx: Tx, seat: number): PlayerState {
  const p = tx.s.players[seat]!;
  if (tx.owned.has(seat)) return p;
  tx.owned.add(seat);
  const copy: PlayerState = {
    ...p,
    hand: p.hand.slice(),
    bank: p.bank.slice(),
    sets: p.sets.map((set) => ({ ...set, cards: set.cards.slice() })),
  };
  tx.s.players[seat] = copy;
  return copy;
}

/** Makes drawPile and discard safe to change. */
export function ownPiles(tx: Tx): GameState {
  if (!tx.pilesOwned) {
    tx.pilesOwned = true;
    tx.s.drawPile = tx.s.drawPile.slice();
    tx.s.discard = tx.s.discard.slice();
  }
  return tx.s;
}

type Fact<E> = E extends GameEvent ? Omit<E, 'seq' | 'at'> : never;

export function emit(tx: Tx, fact: Fact<GameEvent>): void {
  tx.events.push({ ...fact, seq: tx.s.log.length + tx.events.length, at: tx.now } as GameEvent);
}

export function remove(list: CardId[], id: CardId): void {
  list.splice(list.indexOf(id), 1);
}

/** Moves cards from a hand to the top of the discard pile. */
export function discardFromHand(tx: Tx, seat: number, ids: readonly CardId[]): void {
  const { hand } = own(tx, seat);
  for (const id of ids) remove(hand, id);
  ownPiles(tx).discard.push(...ids);
}
