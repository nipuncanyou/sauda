import {
  card,
  type Card, type CardId, type GameState, type Group, type PlayerAction, type PlayerState,
} from '@sauda/contracts';
import { waitingOn } from './pending.js';
import { suggestPayment } from './payment.js';
import { checkBuild, checkMoveBuildings, groupsOf, others } from './plays.js';
import { isFull } from './sets.js';
import { autoDiscard } from './turn.js';

/** Every legal move for one seat; for `pay` and `discard`, one representative choice of cards. */
export function legalActions(state: GameState, seat: number): PlayerAction[] {
  const player = state.players[seat];
  if (!player || state.phase === 'over') return [];
  if (state.pending) return answers(state, player);
  if (state.turn.seat !== seat) return [];
  switch (state.phase) {
    case 'awaitDraw': return [{ type: 'draw', seat }];
    case 'discard': return [{ type: 'discard', seat, cards: autoDiscard(state, seat) }];
    default: return turnMoves(state, player);
  }
}

function answers(state: GameState, { seat, hand }: PlayerState): PlayerAction[] {
  const pending = state.pending!;
  if (state.phase === 'payment') {
    const cards = suggestPayment(state, seat);
    return cards ? [{ type: 'pay', seat, cards }] : [];
  }
  const nahis = hand.filter((id) => isAction(card(id), 'nahi'));
  return pending.targets.filter((t) => waitingOn(pending, t) === seat).flatMap((t): PlayerAction[] => {
    const against = t.seat === seat ? pending.source : t.seat;
    return [{ type: 'accept', seat, against }, ...nahis.map((id) => ({ type: 'nahi' as const, seat, card: id, against }))];
  });
}

const isAction = (c: Card, name: string) => c.kind === 'action' && c.action === name;

/** Table cards that chori and adla-badli may touch. */
const loose = (p: PlayerState): CardId[] => p.sets.filter((s) => !isFull(s)).flatMap((s) => s.cards);

function turnMoves(state: GameState, player: PlayerState): PlayerAction[] {
  const { seat } = player;
  const moves: PlayerAction[] = [{ type: 'endTurn', seat }];
  if (state.turn.extensionsUsed < state.config.extensions) moves.push({ type: 'extend', seat });
  for (const set of player.sets) {
    for (const id of set.cards) {
      const c = card(id);
      if (c.kind !== 'wild') continue;
      for (const group of c.groups) if (group !== set.group) moves.push({ type: 'moveWild', seat, card: id, group });
    }
    for (const to of player.sets) {
      if (!checkMoveBuildings(player, set.id, to.id)) moves.push({ type: 'moveBuildings', seat, fromSet: set.id, toSet: to.id });
    }
  }
  const playsLeft = state.config.playsPerTurn - state.turn.playsUsed;
  if (playsLeft > 0) for (const id of player.hand) moves.push(...plays(state, player, id, playsLeft));
  return moves;
}

function plays(state: GameState, player: PlayerState, id: CardId, playsLeft: number): PlayerAction[] {
  const { seat } = player;
  const c = card(id);
  if (c.kind === 'property' || c.kind === 'wild') {
    return groupsOf(c).map((group) => ({ type: 'layProperty', seat, card: id, group }));
  }
  const moves: PlayerAction[] = [{ type: 'bank', seat, card: id }];
  const rivals = others({ s: state }, seat).map((s) => state.players[s]!);
  if (c.kind === 'rent') {
    const held = new Set<Group>(player.sets.filter((s) => s.cards.length > 0).map((s) => s.group));
    const targets = c.any ? rivals.map((r) => r.seat) : [null];
    for (const group of c.groups) {
      if (!held.has(group)) continue;
      for (const doubles of doubleChoices(player.hand, playsLeft - 1)) {
        for (const target of targets) moves.push({ type: 'rent', seat, card: id, group, doubles, target });
      }
    }
  }
  if (c.kind !== 'action') return moves;
  switch (c.action) {
    case 'chalo':
    case 'shagun':
      moves.push({ type: c.action, seat, card: id });
      break;
    case 'makan':
    case 'hotel':
      for (const s of player.sets) if (!checkBuild(player, id, s.id)) moves.push({ type: 'build', seat, card: id, setId: s.id });
      break;
    case 'vasooli':
      for (const r of rivals) moves.push({ type: 'vasooli', seat, card: id, target: r.seat });
      break;
    case 'kabza':
      for (const r of rivals) {
        for (const s of r.sets) if (isFull(s)) moves.push({ type: 'kabza', seat, card: id, target: r.seat, setId: s.id });
      }
      break;
    case 'chori':
      for (const r of rivals) for (const take of loose(r)) moves.push({ type: 'chori', seat, card: id, target: r.seat, take });
      break;
    case 'adlaBadli':
      for (const give of loose(player)) {
        for (const r of rivals) for (const take of loose(r)) moves.push({ type: 'adlaBadli', seat, card: id, target: r.seat, take, give });
      }
      break;
    default: break; // nahi and do guna are never played on their own
  }
  return moves;
}

function doubleChoices(hand: readonly CardId[], room: number): CardId[][] {
  const held = hand.filter((id) => isAction(card(id), 'doGuna'));
  const choices: CardId[][] = [[]];
  if (room >= 1) for (const id of held) choices.push([id]);
  // With several decks a hand can hold more than two; a rent card still takes two at most.
  if (room >= 2) held.forEach((a, i) => { for (const b of held.slice(i + 1)) choices.push([a, b]); });
  return choices;
}
