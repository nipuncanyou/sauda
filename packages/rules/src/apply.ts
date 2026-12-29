import {
  card,
  type Action, type GameEvent, type GameState, type PlayerAction, type RejectCode, type TargetState,
} from '@sauda/contracts';
import { timeout } from './clock.js';
import { letStand, pay, playNahi, waitingOn } from './pending.js';
import { moveBuildings, moveWild, play, playCost } from './plays.js';
import { discard, draw, endTurn, extend } from './turn.js';
import { begin, emit, finish, own, type Tx } from './tx.js';

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; code: RejectCode; detail?: string };

export function applyAction(state: GameState, action: Action, ctx: { now: number }): ApplyResult {
  if (state.phase === 'over') return { ok: false, code: 'gameOver' };
  const tx = begin(state, ctx.now);
  const code = dispatch(tx, action);
  return code ? { ok: false, code } : { ok: true, state: finish(tx), events: tx.events };
}

function dispatch(tx: Tx, a: Action): RejectCode | null {
  switch (a.type) {
    case 'timeout': return timeout(tx);
    case 'connection': return connection(tx, a.seat, a.connected);
    case 'nahi':
    case 'accept':
    case 'pay': return answer(tx, a);
    default: return turnAction(tx, a);
  }
}

function connection(tx: Tx, seat: number, connected: boolean): RejectCode | null {
  if (seat >= tx.s.players.length) return 'illegalTarget';
  if (tx.s.players[seat]!.connected === connected) return 'noChange';
  const player = own(tx, seat);
  player.connected = connected;
  player.disconnectedAt = connected ? null : tx.now;
  emit(tx, { type: 'connection', seat, connected });
  return null;
}

/** nahi, accept and pay: legal for whoever a pending card is waiting on, on anyone's turn. */
function answer(tx: Tx, a: Extract<PlayerAction, { type: 'nahi' | 'accept' | 'pay' }>): RejectCode | null {
  const { pending, phase, players, turn } = tx.s;
  const mine = pending?.targets.filter((t) => waitingOn(pending, t) === a.seat) ?? [];
  if (pending ? mine.length === 0 : a.seat !== turn.seat) return 'notAwaitingYou';
  if (phase !== (a.type === 'pay' ? 'payment' : 'reaction')) return 'wrongPhase';
  if (a.type === 'pay') return pay(tx, mine[0]!, a.cards);

  // A target answers the source. The source may face several nahis and says whose it answers.
  const facing = (t: TargetState) => (t.seat === a.seat ? pending!.source : t.seat);
  const t = mine.find((x) => facing(x) === a.against);
  if (!t) return 'notAwaitingYou';
  if (a.type === 'accept') {
    letStand(tx, t, false);
    return null;
  }
  if (!players[a.seat]!.hand.includes(a.card)) return 'cardNotInHand';
  const c = card(a.card);
  if (c.kind !== 'action' || c.action !== 'nahi') return 'wrongCard';
  playNahi(tx, t, a.seat, a.against, a.card);
  return null;
}

function turnAction(tx: Tx, a: Exclude<PlayerAction, { type: 'nahi' | 'accept' | 'pay' }>): RejectCode | null {
  const { turn, phase } = tx.s;
  if (a.seat !== turn.seat) return 'notYourTurn';
  if (phase !== (a.type === 'draw' ? 'awaitDraw' : a.type === 'discard' ? 'discard' : 'action')) return 'wrongPhase';
  switch (a.type) {
    case 'draw': return draw(tx);
    case 'discard': return discard(tx, a.cards);
    case 'endTurn': return endTurn(tx);
    case 'extend': return extend(tx);
    case 'moveWild': return moveWild(tx, a);
    case 'moveBuildings': return moveBuildings(tx, a);
    default:
      if (turn.playsUsed + playCost(a) > tx.s.config.playsPerTurn) return 'noPlaysLeft';
      return play(tx, a);
  }
}
