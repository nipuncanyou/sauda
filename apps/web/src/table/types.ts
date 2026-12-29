import type {
  GameEvent, GameRecord, LobbyAction, PlayerAction, RejectCode, RoomError, RoomView, StateView,
} from '@sauda/contracts';

/** Anything a table can tell the screens. */
export type TableEvent =
  | { type: 'room'; room: RoomView }
  | { type: 'update'; events: GameEvent[]; view: StateView }
  | { type: 'reject'; code: RejectCode }
  | { type: 'roomError'; code: RoomError }
  /** The line to the table dropped or came back. A table in the browser never sends this. */
  | { type: 'link'; up: boolean };

/** A finished game, with enough to rebuild every number about it. */
export interface FinishedGame {
  record: GameRecord;
  /** Seat order. Keys tell friends apart from game to game without being a credential. */
  players: { key: string; name: string }[];
  you: number;
}

/**
 * Where a game is played. `local` runs the rules in this browser against bots, `remote` talks to the
 * server. Screens are given one of these and must not ask which.
 */
export interface Table {
  /** Link to send to friends, or null when there is nobody to invite. */
  readonly invite: string | null;
  /** Kept apart in the stats: beating a bot is not beating a friend. */
  readonly practice: boolean;
  /** The tutorial: laid out in advance, only the move being taught is taken, and nothing is kept. */
  readonly lesson?: true;
  /** Starts the flow of events. The current state comes first. Returns the way to stop. */
  listen(fn: (e: TableEvent) => void): () => void;
  play(action: PlayerAction): void;
  lobby(action: LobbyAction): void;
  /** The table's clock. Deadlines are on this clock, not the phone's. */
  now(): number;
  /** The finished game, once it is over. */
  finished(): Promise<FinishedGame | null>;
  /** Take the seat back after it was opened on another screen. */
  playHere(): void;
  /** Leave without giving up the seat. */
  close(): void;
}
