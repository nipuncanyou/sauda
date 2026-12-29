import {
  card,
  type CardId, type GameState, type RejectCode,
} from '@sauda/contracts';
import { Rng } from './rng.js';
import { discardFromHand, emit, own, ownPiles, type Tx } from './tx.js';
import { checkWin, winOnTiebreak } from './win.js';

export function drawCards(tx: Tx, seat: number, wanted: number): void {
  const s = ownPiles(tx);
  const got: CardId[] = [];
  while (got.length < wanted) {
    if (s.drawPile.length === 0) {
      if (s.discard.length === 0) break;
      const rng = Rng.load(s.rng);
      s.drawPile = rng.shuffle(s.discard);
      s.discard = [];
      s.rng = rng.save();
      emit(tx, { type: 'reshuffled', count: s.drawPile.length });
    }
    got.push(...s.drawPile.splice(0, wanted - got.length));
  }
  own(tx, seat).hand.push(...got);
  emit(tx, { type: 'drew', seat, count: got.length, cards: got });
}

export function startTurn(tx: Tx, seat: number, number: number, dryTurns = 0): void {
  const { s, now } = tx;
  s.turn = {
    number, seat, playsUsed: 0, drawn: false, startedAt: now,
    deadline: now + s.config.turnSeconds * 1000, extensionsUsed: 0, dryTurns,
  };
  s.phase = 'awaitDraw';
  emit(tx, { type: 'turnStarted', seat, turn: number });
  // Only ownTurnOnly can find a winner here: sets gained on other players' turns start to count.
  checkWin(tx);
}

const isChalo = (id: CardId | undefined): boolean => {
  const c = id === undefined ? null : card(id);
  return c?.kind === 'action' && c.action === 'chalo';
};

/**
 * Nothing to draw, and nothing was played this turn. Neither holding back a useless card nor
 * playing a chalo that only draws itself back may stall the game. One that also drew another
 * card was a real play.
 */
function isDry({ s, events }: Tx): boolean {
  if (s.drawPile.length > 0 || s.discard.length > 0) return false;
  if (s.turn.playsUsed === 0) return true;
  const log = [...s.log, ...events];
  const turn = log.slice(log.findLastIndex((e) => e.type === 'turnStarted'));
  const idle = turn.filter((e, i) => {
    if (e.type !== 'playedAction' || !isChalo(e.cards[0])) return false;
    const drew = turn.slice(i).find((x) => x.type === 'drew');
    return !drew?.cards?.some((id) => id !== e.cards[0]);
  });
  return idle.length === s.turn.playsUsed;
}

function passTurn(tx: Tx, reason: 'ended' | 'timeout'): void {
  const { seat, number } = tx.s.turn;
  emit(tx, { type: 'turnEnded', seat, reason });
  const dryTurns = isDry(tx) ? tx.s.turn.dryTurns + 1 : 0;
  tx.s.turn.dryTurns = dryTurns;
  // A whole round of that: everyone had a last turn to play or rearrange wilds, and nobody won.
  if (dryTurns >= tx.s.players.length && tx.s.config.stuckGame === 'tiebreak') return winOnTiebreak(tx, 'tiebreak');
  if (tx.s.config.roundLimit > 0 && number >= tx.s.config.roundLimit * tx.s.players.length) return winOnTiebreak(tx, 'rounds');
  startTurn(tx, (seat + 1) % tx.s.players.length, number + 1, dryTurns);
}

export function draw(tx: Tx): null {
  const { seat } = tx.s.turn;
  drawCards(tx, seat, tx.s.players[seat]!.hand.length === 0 ? Math.max(5, tx.s.config.drawPerTurn) : tx.s.config.drawPerTurn);
  tx.s.turn.drawn = true;
  tx.s.phase = 'action';
  return null;
}

export function endTurn(tx: Tx): null {
  if (tx.s.players[tx.s.turn.seat]!.hand.length > tx.s.config.handLimit) tx.s.phase = 'discard';
  else passTurn(tx, 'ended');
  return null;
}

export function discard(tx: Tx, cards: readonly CardId[]): RejectCode | null {
  const { seat } = tx.s.turn;
  const { hand } = tx.s.players[seat]!;
  if (new Set(cards).size !== cards.length) return 'duplicateCard';
  if (cards.some((id) => !hand.includes(id))) return 'cardNotInHand';
  if (cards.length !== hand.length - tx.s.config.handLimit) return 'wrongDiscardCount';
  discardFromHand(tx, seat, cards);
  emit(tx, { type: 'discarded', seat, cards: [...cards], auto: false });
  passTurn(tx, 'ended');
  return null;
}

export function extend(tx: Tx): RejectCode | null {
  const { turn, config } = tx.s;
  if (turn.extensionsUsed >= config.extensions) return 'noExtensionsLeft';
  turn.extensionsUsed += 1;
  turn.deadline! += config.extensionSeconds * 1000;
  emit(tx, { type: 'extended', seat: turn.seat, deadline: turn.deadline! });
  return null;
}

export const byId = (a: CardId, b: CardId): number => (a < b ? -1 : a > b ? 1 : 0);

/** An any-group wild is worth nothing in the bank and the most on the table, so the clock gives it up last. */
const keepWorth = (id: CardId): number => card(id).value || Infinity;

/** What the clock throws away: lowest bank value first, then card id, any-group wilds last. */
export function autoDiscard(state: GameState, seat: number): CardId[] {
  const { hand } = state.players[seat]!;
  return hand
    .toSorted((a, b) => (keepWorth(a) === keepWorth(b) ? byId(a, b) : keepWorth(a) - keepWorth(b)))
    .slice(0, Math.max(0, hand.length - state.config.handLimit));
}

export function timeOutTurn(tx: Tx): void {
  const { seat, drawn } = tx.s.turn;
  if (!drawn) draw(tx);
  const cards = autoDiscard(tx.s, seat);
  if (cards.length > 0) {
    discardFromHand(tx, seat, cards);
    emit(tx, { type: 'discarded', seat, cards, auto: true });
  }
  own(tx, seat).timeouts += 1;
  passTurn(tx, 'timeout');
}
