import {
  type Action, type GameEvent, type GameRecord, type GameState, type PlayerAction, type RejectCode,
  type RulesConfig, type ServerMessage,
} from '@sauda/contracts';
import { applyAction, createGame, eventsFor, nextDeadline, stateHash, viewFor } from '@sauda/rules';
import { Bots } from './bots.js';
import { GameClock } from './clock.js';
import type { Pace } from './options.js';

type Answer = Extract<PlayerAction, { type: 'nahi' | 'accept' }>;
type Update = Extract<ServerMessage, { type: 'update' }>;
export type Verdict = { ok: true } | { ok: false; code: RejectCode; detail?: string };

export interface GameInput {
  seed: string;
  players: { id: string; name: string }[];
  config: Partial<RulesConfig>;
  holdMs: number;
  freeMovesPerTurn: number;
  /** Player ids the server plays for. */
  bots: ReadonlySet<string>;
  botPace: Pace;
  botSeed: number;
  /** Something went wrong that the game has already recovered from. For the log. */
  fault: (error: unknown) => void;
  /** Called after every applied action, with the events it produced. */
  changed: (events: GameEvent[]) => void;
}

/** One running game: the engine's state, its clock, its action list and the answers being held. */
export class Game {
  private state: GameState;
  private readonly clock = new GameClock();
  private readonly record: GameRecord;
  private held: { due: number; action: Answer }[] = [];
  private readonly bots: Bots;

  constructor(private readonly input: GameInput) {
    const { seed, players, config } = input;
    const startedAt = this.clock.now();
    this.state = createGame({ seed, players, config, now: startedAt });
    this.record = { seed, startedAt, config: this.state.config, players, actions: [], finalHash: '' };
    const seats = this.state.players.filter((p) => input.bots.has(p.id)).map((p) => p.seat);
    this.bots = new Bots(seats, input.botPace, input.botSeed);
    this.planBots();
  }

  get over(): boolean { return this.state.phase === 'over'; }
  get lastSeq(): number { return this.state.log.length - 1; }
  get paused(): boolean { return this.clock.paused; }

  seatOf(playerId: string): number {
    return this.state.players.findIndex((p) => p.id === playerId);
  }

  /** The only bytes about a game that ever leave the server while it runs. */
  update(seat: number, events: readonly GameEvent[]): Update {
    return {
      type: 'update', seq: this.lastSeq, events: eventsFor(events, seat, this.state.config),
      stateView: viewFor(this.state, seat), now: this.clock.now(),
    };
  }

  /** What a returning player missed, or no events at all if that is too much or makes no sense. */
  resume(seat: number, lastSeq: number, maxTail: number): Update {
    const missed = this.lastSeq - lastSeq;
    return this.update(seat, missed >= 0 && missed <= maxTail ? this.state.log.slice(lastSeq + 1) : []);
  }

  private apply(action: Action, at: number): Verdict {
    const result = applyAction(this.state, action, { now: at });
    if (!result.ok) return result;
    this.clock.reached(at);
    this.state = result.state;
    this.record.actions.push({ at, action });
    this.planBots();
    this.input.changed(result.events);
    return { ok: true };
  }

  /** Milliseconds until `advance` has something to do, or null. */
  wait(): number | null {
    if (this.over || this.paused) return null;
    const due = Math.min(this.held[0]?.due ?? Infinity, nextDeadline(this.state) ?? Infinity, this.bots.next());
    return Math.max(0, due - this.clock.now());
  }

  private planBots(): void {
    this.bots.plan(this.state, this.answered, this.clock.now());
  }

  /** Whether this seat has already answered, and the answer is still being held. */
  private readonly answered = (seat: number, against: number): boolean =>
    this.held.some((h) => h.action.seat === seat && h.action.against === against);

  /** Lets time catch up: held answers first, since they arrived inside their window, then bots, then the clocks. */
  advance(): void {
    if (this.over || this.paused) return;
    const now = this.clock.now();
    // An answer can end the game, which leaves nothing for the others to answer.
    while (!this.over && this.held.length > 0 && this.held[0]!.due <= now) {
      const { action } = this.held.shift()!;
      const done = this.apply(action, now);
      if (done.ok) continue;
      // Dropped, never thrown: the question is still open, and its own clock will settle it.
      this.input.fault(new Error(`a held ${action.type} was refused: ${done.code}`));
      this.planBots();
    }
    // One bot's move can change what the next is asked, so the list is read again each time.
    for (let seat = this.bots.due(now); seat !== null; seat = this.bots.due(now)) {
      this.bots.act(this.state, seat, this.answered, (action) => this.take(action), this.input.fault);
    }
    if (this.over) return;
    const deadline = nextDeadline(this.state);
    if (deadline !== null && deadline <= now) this.apply({ type: 'timeout' }, Math.max(now, deadline));
  }

  /** A player's move, already stamped with their seat. */
  play(action: PlayerAction): Verdict {
    this.advance();
    return this.take(action);
  }

  private take(action: PlayerAction): Verdict {
    const now = this.clock.now();
    if (action.type === 'moveWild' || action.type === 'moveBuildings') return this.rearrange(action, now);
    if (action.type !== 'nahi' && action.type !== 'accept') return this.apply(action, now);

    const { seat, against } = action;
    if (this.answered(seat, against)) {
      return { ok: false, code: 'notAwaitingYou', detail: 'alreadyAnswered' };
    }
    // The state still shows this card in hand, so the engine cannot see that it is already promised to someone else.
    if (action.type === 'nahi' && this.held.some((h) => h.action.type === 'nahi' && h.action.card === action.card)) {
      return { ok: false, code: 'notAwaitingYou', detail: 'cardAlreadyPlayed' };
    }
    const trial = applyAction(this.state, action, { now });
    if (!trial.ok) return trial;
    // The engine took it, so exactly one window of this pair is open. A nahi window opened nahiSeconds before it ends.
    const { source, targets } = this.state.pending!;
    const window = targets.find((t) => t.seat === (seat === source ? against : seat))!;
    const due = window.deadline! - this.state.config.nahiSeconds * 1000 + this.input.holdMs;
    if (due <= now) return this.apply(action, now);
    /*
     * The engine hears a held answer when the table does. Whatever window it opens, or payment
     * it starts, therefore begins at the broadcast, and nobody loses time to the hold. Equal
     * due times go by seat, so the order does not say who was quicker either.
     */
    this.held.push({ due, action });
    this.held.sort((a, b) => a.due - b.due || a.action.seat - b.action.seat || a.action.against - b.action.against);
    this.planBots();
    return { ok: true };
  }

  private rearranged = { turn: 0, times: 0 };
  /** Free moves cost no play, so without a limit one player could make the log grow for ever. */
  private rearrange(action: PlayerAction, now: number): Verdict {
    const { number } = this.state.turn;
    if (this.rearranged.turn !== number) this.rearranged = { turn: number, times: 0 };
    if (this.rearranged.times >= this.input.freeMovesPerTurn) return { ok: false, code: 'wrongPhase', detail: 'tooManyMoves' };
    const done = this.apply(action, now);
    if (done.ok) this.rearranged.times += 1;
    return done;
  }

  connection(seat: number, connected: boolean): void {
    if (connected) this.clock.resume();
    this.advance();
    this.apply({ type: 'connection', seat, connected }, this.clock.now());
  }

  /** Nobody is here: stop the clock. `connection` starts it again. */
  pause(): void {
    this.clock.pause();
  }

  /** The finished game without player ids. They are part of the state, so the hash is taken again, from the end: replaying here would stop every other table. */
  publicRecord(): GameRecord {
    return (this.shared ??= this.redact());
  }
  private shared: GameRecord | null = null;

  private redact(): GameRecord {
    const players = this.record.players.map(({ name }, i) => ({ id: `player-${i + 1}`, name }));
    const record = { ...this.record, players };
    const state = { ...this.state, players: this.state.players.map((p) => ({ ...p, id: players[this.record.players.findIndex((x) => x.id === p.id)]!.id })) };
    return { ...record, finalHash: stateHash(state) };
  }
}
