import {
  card, GROUP_INFO,
  type ActionName, type Card, type CardId, type Group, type PlayerAction, type PlayerState, type RejectCode,
} from '@sauda/contracts';
import { openPending } from './pending.js';
import { addToSets, changeSets, isFull, rentFor, setById, setHolding, takeFromSets } from './sets.js';
import { drawCards } from './turn.js';
import { discardFromHand, emit, own, remove, type Tx } from './tx.js';
import { checkWin } from './win.js';

type Of<T extends PlayerAction['type']> = Extract<PlayerAction, { type: T }>;
export type Play = Of<'bank' | 'layProperty' | 'build' | 'chalo' | 'kabza' | 'chori' | 'adlaBadli' | 'vasooli' | 'shagun' | 'rent'>;

const VASOOLI = 5;
const SHAGUN = 2;

export const groupsOf = (c: Card): readonly Group[] => (c.kind === 'property' ? [c.group] : c.kind === 'wild' ? c.groups : []);
const isAction = (id: CardId, name: ActionName) => {
  const c = card(id);
  return c.kind === 'action' && c.action === name;
};

/** Every other seat, in turn order from the player's left. */
export const others = (tx: Pick<Tx, 's'>, seat: number): number[] => {
  const n = tx.s.players.length;
  return Array.from({ length: n - 1 }, (_, i) => (seat + 1 + i) % n);
};

export const playCost = (a: Play): number => (a.type === 'rent' ? 1 + a.doubles.length : 1);

/** Checks the card and target, then plays it. The caller has checked turn, phase and plays left. */
export function play(tx: Tx, a: Play): RejectCode | null {
  const { hand } = tx.s.players[a.seat]!;
  if (!hand.includes(a.card)) return 'cardNotInHand';
  const bad = perform(tx, a);
  if (!bad) tx.s.turn.playsUsed += playCost(a);
  return bad;
}

function perform(tx: Tx, a: Play): RejectCode | null {
  switch (a.type) {
    case 'bank': return bank(tx, a);
    case 'layProperty': return layProperty(tx, a);
    case 'build': return build(tx, a);
    case 'rent': return rent(tx, a);
    default: break;
  }
  if (!isAction(a.card, a.type)) return 'wrongCard';
  switch (a.type) {
    case 'chalo':
      spend(tx, a.seat, [a.card], []);
      drawCards(tx, a.seat, 2);
      return null;
    case 'shagun':
      return charge(tx, a.seat, [a.card], 'shagun', SHAGUN, null, others(tx, a.seat));
    case 'vasooli':
      if (!isOpponent(tx, a)) return 'illegalTarget';
      return charge(tx, a.seat, [a.card], 'vasooli', VASOOLI, null, [a.target]);
    case 'kabza': return kabza(tx, a);
    default: return takeOne(tx, a);
  }
}

const isOpponent = (tx: Tx, a: { seat: number; target: number }) =>
  a.target !== a.seat && a.target < tx.s.players.length;

/** The card reaches the discard pile before it acts, so a chalo can be reshuffled and drawn again. */
function spend(tx: Tx, seat: number, cards: CardId[], targets: number[], group: Group | null = null): void {
  discardFromHand(tx, seat, cards);
  emit(tx, { type: 'playedAction', seat, cards, targets, group });
}

function charge(
  tx: Tx, seat: number, cards: CardId[], reason: 'rent' | 'vasooli' | 'shagun',
  amount: number, group: Group | null, targets: number[],
): null {
  spend(tx, seat, cards, targets, group);
  openPending(tx, seat, cards, { type: 'charge', reason, amount, group }, targets);
  return null;
}

function bank(tx: Tx, a: Of<'bank'>): RejectCode | null {
  if (groupsOf(card(a.card)).length > 0) return 'notBankable';
  const player = own(tx, a.seat);
  remove(player.hand, a.card);
  player.bank.push(a.card);
  emit(tx, { type: 'banked', seat: a.seat, card: a.card });
  checkWin(tx);
  return null;
}

function layProperty(tx: Tx, a: Of<'layProperty'>): RejectCode | null {
  const groups = groupsOf(card(a.card));
  if (groups.length === 0) return 'wrongCard';
  if (!groups.includes(a.group)) return 'illegalGroup';
  changeSets(tx, [a.seat], () => {
    const player = own(tx, a.seat);
    remove(player.hand, a.card);
    addToSets(tx, player, a.card, a.group);
    emit(tx, { type: 'laidProperty', seat: a.seat, card: a.card, group: a.group });
  });
  return null;
}

export function checkBuild(player: PlayerState, id: CardId, setId: string): RejectCode | null {
  const house = isAction(id, 'makan');
  if (!house && !isAction(id, 'hotel')) return 'wrongCard';
  const set = setById(player, setId);
  if (!set) return 'setNotFound';
  if (!GROUP_INFO[set.group].buildable) return 'cannotBuildHere';
  if (!isFull(set)) return 'setIncomplete';
  if (!house && !set.house) return 'hotelNeedsHouse';
  return (house ? set.house : set.hotel) ? 'cannotBuildHere' : null;
}

function build(tx: Tx, a: Of<'build'>): RejectCode | null {
  const bad = checkBuild(tx.s.players[a.seat]!, a.card, a.setId);
  if (bad) return bad;
  const building = isAction(a.card, 'makan') ? 'house' : 'hotel';
  const player = own(tx, a.seat);
  remove(player.hand, a.card);
  setById(player, a.setId)![building] = a.card;
  emit(tx, { type: 'built', seat: a.seat, card: a.card, setId: a.setId, building });
  return null;
}

function rent(tx: Tx, a: Of<'rent'>): RejectCode | null {
  const { hand } = tx.s.players[a.seat]!;
  const c = card(a.card);
  if (c.kind !== 'rent') return 'wrongCard';
  const cards = [a.card, ...a.doubles];
  if (new Set(cards).size !== cards.length) return 'duplicateCard';
  if (!cards.every((id) => hand.includes(id))) return 'cardNotInHand';
  if (!a.doubles.every((id) => isAction(id, 'doGuna'))) return 'wrongCard';
  if (!c.groups.includes(a.group)) return 'illegalGroup';
  const base = rentFor(tx.s, a.seat, a.group);
  if (base === 0) return 'noPropertyInGroup';
  // Two-group cards charge everyone, so naming one player is as wrong as naming nobody for an any-group card.
  if (c.any ? a.target === null || !isOpponent(tx, { seat: a.seat, target: a.target }) : a.target !== null) return 'illegalTarget';
  const targets = a.target === null ? others(tx, a.seat) : [a.target];
  return charge(tx, a.seat, cards, 'rent', base * 2 ** a.doubles.length, a.group, targets);
}

function kabza(tx: Tx, a: Of<'kabza'>): RejectCode | null {
  if (!isOpponent(tx, a)) return 'illegalTarget';
  const set = setById(tx.s.players[a.target]!, a.setId);
  if (!set) return 'setNotFound';
  if (!isFull(set)) return 'setIncomplete';
  spend(tx, a.seat, [a.card], [a.target], set.group);
  openPending(tx, a.seat, [a.card], { type: 'kabza', setId: a.setId }, [a.target]);
  return null;
}

function takeOne(tx: Tx, a: Of<'chori' | 'adlaBadli'>): RejectCode | null {
  if (a.type === 'adlaBadli') {
    const mine = setHolding(tx.s.players[a.seat]!, a.give);
    if (!mine) return 'cardNotYours';
    if (isFull(mine)) return 'setComplete';
  }
  if (!isOpponent(tx, a)) return 'illegalTarget';
  const theirs = setHolding(tx.s.players[a.target]!, a.take);
  if (!theirs) return 'illegalTarget';
  if (isFull(theirs)) return 'setComplete';
  spend(tx, a.seat, [a.card], [a.target]);
  openPending(tx, a.seat, [a.card],
    a.type === 'chori' ? { type: 'chori', take: a.take } : { type: 'adlaBadli', take: a.take, give: a.give }, [a.target]);
  return null;
}

export function moveWild(tx: Tx, a: Of<'moveWild'>): RejectCode | null {
  const set = setHolding(tx.s.players[a.seat]!, a.card);
  if (!set) return 'cardNotYours';
  const c = card(a.card);
  if (c.kind !== 'wild') return 'wrongCard';
  if (!c.groups.includes(a.group)) return 'illegalGroup';
  if (set.group === a.group) return 'noChange';
  changeSets(tx, [a.seat], () => {
    const player = own(tx, a.seat);
    const from = takeFromSets(player, a.card);
    addToSets(tx, player, a.card, a.group);
    emit(tx, { type: 'movedWild', seat: a.seat, card: a.card, from, to: a.group });
  });
  return null;
}

export function checkMoveBuildings(player: PlayerState, fromSet: string, toSet: string): RejectCode | null {
  const from = setById(player, fromSet);
  const to = setById(player, toSet);
  if (!from || !to) return 'setNotFound';
  if (from === to || !from.house) return 'noChange';
  if (!GROUP_INFO[to.group].buildable) return 'cannotBuildHere';
  if (!isFull(to)) return 'setIncomplete';
  return to.house ? 'cannotBuildHere' : null;
}

export function moveBuildings(tx: Tx, a: Of<'moveBuildings'>): RejectCode | null {
  const bad = checkMoveBuildings(tx.s.players[a.seat]!, a.fromSet, a.toSet);
  if (bad) return bad;
  changeSets(tx, [a.seat], () => {
    const player = own(tx, a.seat);
    const from = setById(player, a.fromSet)!;
    const to = setById(player, a.toSet)!;
    [to.house, to.hotel, from.house, from.hotel] = [from.house, from.hotel, null, null];
    emit(tx, { type: 'movedBuildings', seat: a.seat, fromSet: a.fromSet, toSet: a.toSet });
  });
  return null;
}
