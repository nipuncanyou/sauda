import type { CardId, PendingEffect, Pending, RejectCode, TargetState } from '@sauda/contracts';
import { checkPayment, forcedPayment, transfer } from './payment.js';
import { addToSets, changeSets, setById, takeFromSets } from './sets.js';
import { discardFromHand, emit, own, type Tx } from './tx.js';

/** The seat a target's open window is waiting for. */
export const waitingOn = (pending: Pending, t: TargetState): number | null =>
  t.status === 'deciding' || t.status === 'paying' ? t.seat : t.status === 'countered' ? pending.source : null;

const nahiWindow = (tx: Tx) => tx.now + tx.s.config.nahiSeconds * 1000;

/** Puts a played card before its targets. The cards are already in the discard pile. */
export function openPending(tx: Tx, source: number, cards: CardId[], effect: PendingEffect, seats: readonly number[]): void {
  const { s } = tx;
  const targets = seats.map((seat): TargetState => {
    const due = effect.type === 'charge' ? effect.amount : 0;
    let broke = false;
    if (effect.type === 'charge') {
      emit(tx, { type: 'charged', seat, by: source, amount: due, reason: effect.reason });
      broke = forcedPayment(s.players[seat]!, due, s.config)?.length === 0;
      if (broke) emit(tx, { type: 'paid', seat, to: source, due, total: 0, cards: [], auto: true });
    }
    return { seat, status: broke ? 'settled' : 'deciding', due, nahis: 0, deadline: broke ? null : nahiWindow(tx) };
  });
  if (targets.every((t) => t.status === 'settled')) return; // nobody can pay: the turn clock never stops
  s.pending = { source, cards, effect, targets, turnMsLeft: Math.max(0, s.turn.deadline! - tx.now) };
  s.turn.deadline = null;
  s.phase = 'reaction';
}

function close(tx: Tx): void {
  tx.s.turn.deadline = tx.now + tx.s.pending!.turnMsLeft;
  tx.s.pending = null;
  tx.s.phase = 'action';
}

/** Hands over one payment. Afterwards the game may be over, or the card finished. */
export function settle(tx: Tx, t: TargetState, cards: readonly CardId[], auto: boolean): void {
  t.status = 'settled';
  t.deadline = null;
  transfer(tx, t.seat, tx.s.pending!.source, t.due, cards, auto);
  if (tx.s.pending?.targets.every((x) => x.status !== 'paying')) close(tx);
}

function collect(tx: Tx, pending: Pending): void {
  const owing = pending.targets.filter((t) => t.status === 'accepted');
  if (owing.length === 0) return close(tx);
  tx.s.phase = 'payment';
  for (const t of owing) {
    t.status = 'paying';
    t.deadline = tx.now + tx.s.config.paySeconds * 1000;
  }
  for (const t of owing) {
    const all = forcedPayment(tx.s.players[t.seat]!, t.due, tx.s.config);
    if (all) settle(tx, t, all, true);
    if (tx.s.winner !== null) return;
  }
}

function takeEffect(tx: Tx, source: number, target: number, effect: Exclude<PendingEffect, { type: 'charge' }>): void {
  changeSets(tx, [target, source], () => {
    const from = own(tx, target);
    const to = own(tx, source);
    if (effect.type === 'kabza') {
      const set = setById(from, effect.setId)!;
      from.sets.splice(from.sets.indexOf(set), 1);
      to.sets.push(set);
      const cards = [...set.cards, set.house, set.hotel].filter((id) => id !== null);
      emit(tx, { type: 'tookSet', seat: source, from: target, group: set.group, cards });
      return;
    }
    const takenGroup = takeFromSets(from, effect.take);
    if (effect.type === 'adlaBadli') {
      addToSets(tx, from, effect.give, takeFromSets(to, effect.give));
      emit(tx, { type: 'swapped', seat: source, with: target, gave: effect.give, took: effect.take });
    } else {
      emit(tx, { type: 'stole', seat: source, from: target, card: effect.take });
    }
    addToSets(tx, to, effect.take, takenGroup);
  });
}

/** Once every target has an answer, the card acts on those who accepted. */
function resolve(tx: Tx): void {
  const pending = tx.s.pending!;
  if (pending.targets.some((t) => t.status === 'deciding' || t.status === 'countered')) return;
  const { effect, source } = pending;
  if (effect.type === 'charge') return collect(tx, pending);
  const t = pending.targets[0]!; // only charges have more than one target
  if (t.status === 'accepted') takeEffect(tx, source, t.seat, effect);
  if (tx.s.pending) close(tx);
}

/** The awaited player lets the last card stand: the target takes the effect, or the source the nahi. */
export function letStand(tx: Tx, t: TargetState, auto: boolean): void {
  const by = tx.s.pending!.source;
  t.deadline = null;
  if (t.status === 'deciding') {
    t.status = 'accepted';
    emit(tx, { type: 'accepted', seat: t.seat, by, auto });
  } else {
    t.status = 'cancelled';
    emit(tx, { type: 'cancelled', seat: t.seat, by });
  }
  resolve(tx);
}

export function playNahi(tx: Tx, t: TargetState, seat: number, against: number, id: CardId): void {
  discardFromHand(tx, seat, [id]);
  t.status = t.status === 'deciding' ? 'countered' : 'deciding';
  t.nahis += 1;
  t.deadline = nahiWindow(tx);
  emit(tx, { type: 'nahi', seat, against, card: id });
}

export function pay(tx: Tx, t: TargetState, cards: readonly CardId[]): RejectCode | null {
  const bad = checkPayment(tx.s.players[t.seat]!, t.due, cards, tx.s.config);
  if (bad) return bad;
  settle(tx, t, cards, false);
  return null;
}
