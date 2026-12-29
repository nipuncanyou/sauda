import type { GameState, RejectCode } from '@sauda/contracts';
import { letStand, settle, waitingOn } from './pending.js';
import { suggestPayment } from './payment.js';
import { timeOutTurn } from './turn.js';
import type { Tx } from './tx.js';

/** When a clock that waits on `seat` really runs out: sooner if they have been away too long. */
function expiry(state: GameState, seat: number, deadline: number): number {
  const { disconnectedAt } = state.players[seat]!;
  return disconnectedAt === null ? deadline : Math.min(deadline, disconnectedAt + state.config.afkSeconds * 1000);
}

/** The earliest time a `timeout` would do something. In the past when someone is already overdue. */
export function nextDeadline(state: GameState): number | null {
  if (state.phase === 'over') return null;
  const { pending, turn } = state;
  if (!pending) return expiry(state, turn.seat, turn.deadline!);
  let first = Infinity;
  for (const t of pending.targets) {
    const seat = waitingOn(pending, t);
    if (seat !== null) first = Math.min(first, expiry(state, seat, t.deadline!));
  }
  return first;
}

function expireOne(tx: Tx): void {
  const { s, now } = tx;
  const { pending } = s;
  if (!pending) return timeOutTurn(tx);
  const t = pending.targets.find((x) => {
    const seat = waitingOn(pending, x);
    return seat !== null && expiry(s, seat, x.deadline!) <= now;
  })!;
  if (t.status === 'paying') settle(tx, t, suggestPayment(s, t.seat)!, true);
  else letStand(tx, t, true);
}

/**
 * Resolves everything that has expired. One answer can open a window that is already
 * overdue for an absent player, so this repeats, but it ends each seat's turn at most
 * once: with everybody away it would otherwise never stop.
 */
export function timeout(tx: Tx): RejectCode | null {
  const passed = new Set<number>();
  let acted = false;
  for (;;) {
    const at = nextDeadline(tx.s);
    if (at === null || at > tx.now) break;
    if (!tx.s.pending) {
      if (passed.has(tx.s.turn.seat)) break;
      passed.add(tx.s.turn.seat);
    }
    expireOne(tx);
    acted = true;
  }
  return acted ? null : 'nothingExpired';
}
