import type { GameState, PlayerAction } from '@sauda/contracts';
import { countsFrom, decide, Dice, legalActions, stateFromView, viewFor, type Counts } from '@sauda/rules';
import type { Pace } from './options.js';

type Question = 'move' | 'answer' | 'pay';
type Answered = (seat: number, against: number) => boolean;

/** The safest things to do when a bot's own choice failed. Anything else legal comes after. */
const PLAIN: readonly PlayerAction['type'][] = ['accept', 'pay', 'draw', 'endTurn', 'discard'];

/** What a bot is waited on for. Everybody at the table can see this much. */
function question({ pending, turn, phase }: GameState, seat: number, answered: Answered): Question | null {
  if (phase === 'over') return null;
  if (!pending) return turn.seat === seat ? 'move' : null;
  if (pending.targets.some((t) => t.status === 'paying' && t.seat === seat)) return 'pay';
  const waits = pending.targets.some((t) =>
    (t.status === 'deciding' && t.seat === seat && !answered(seat, pending.source))
    || (t.status === 'countered' && pending.source === seat && !answered(seat, t.seat)));
  return waits ? 'answer' : null;
}

/**
 * All a bot may know: the view a person in its chair would be sent, less the questions it has
 * already answered. Its choices are made from this and nothing else.
 */
export function botSees(state: GameState, seat: number, answered: Answered): { seen: GameState; counts: Counts } {
  const view = viewFor(state, seat);
  const seen = stateFromView(view);
  const counts = countsFrom(view);
  const { pending } = seen;
  if (!pending) return { seen, counts };
  const targets = pending.targets.filter((t) => !answered(seat, t.seat === seat ? pending.source : t.seat));
  return { seen: { ...seen, pending: { ...pending, targets } }, counts };
}

/** When each bot moves, on the game's clock, and what it does then. */
export class Bots {
  private readonly dice: Dice;
  private readonly plans = new Map<number, { question: Question; at: number }>();

  constructor(private readonly seats: readonly number[], private readonly pace: Pace, seed: number) {
    this.dice = new Dice(seed);
  }

  /** Gives every bot now waited on a time to act. One already thinking about the same thing keeps its time. */
  plan(state: GameState, answered: Answered, now: number): void {
    for (const seat of this.seats) {
      const asked = question(state, seat, answered);
      if (!asked) this.plans.delete(seat);
      else if (this.plans.get(seat)?.question !== asked) this.plans.set(seat, { question: asked, at: now + this.think(asked, state) });
    }
  }

  private think(asked: Question, { config }: GameState): number {
    const [from, to] = this.pace[asked === 'move' ? 'move' : 'answer'];
    const ms = from + this.dice.next() * (to - from);
    // On a ten second clock a bot has to hurry, or it would never finish a turn.
    return asked === 'move' ? Math.min(ms, config.turnSeconds * 100) : ms;
  }

  next(): number {
    return Math.min(Infinity, ...[...this.plans.values()].map((p) => p.at));
  }

  /** The bot whose time came first, or null. */
  due(now: number): number | null {
    const [first] = [...this.plans].filter(([, p]) => p.at <= now).sort((a, b) => a[1].at - b[1].at);
    return first ? first[0] : null;
  }

  /** One move. If the bot breaks or picks something illegal it gets a plain legal move instead. */
  act(state: GameState, seat: number, answered: Answered, take: (action: PlayerAction) => { ok: boolean }, fault: (error: unknown) => void): void {
    const asked = question(state, seat, answered);
    this.plans.delete(seat);
    if (!asked) return;
    const { seen, counts } = botSees(state, seat, answered);
    try {
      const action = decide(seen, seat, this.dice, counts);
      if (action && take({ ...action, seat }).ok) return;
      fault(new Error(`a bot chose ${action?.type ?? 'nothing'}, which was refused`));
    } catch (error) {
      fault(error);
    }
    try {
      const rank = (a: PlayerAction) => (PLAIN.indexOf(a.type) + PLAIN.length + 1) % (PLAIN.length + 1);
      for (const action of legalActions(seen, seat).sort((a, b) => rank(a) - rank(b))) if (take(action).ok) return;
    } catch (error) {
      fault(error);
    }
    // Nothing worked: the clock will move for it, as it does for a person who does nothing.
    this.plans.set(seat, { question: asked, at: Infinity });
  }
}
