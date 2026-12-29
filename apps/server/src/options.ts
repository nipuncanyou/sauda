import { randomBytes, randomInt } from 'node:crypto';
import type { RulesConfig } from '@sauda/contracts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export interface Pace { move: [number, number]; answer: [number, number] }

/** Every number the server lives by. Tests shorten them; production uses them as they are. */
export interface ServerOptions {
  sessionSecret: string;
  sessionMs: number;
  /** A reaction answer is not shown to anyone before its window has been open this long. */
  reactionHoldMs: number;
  /** How long an away player keeps their seat, their lobby place and the host's chair. */
  seatHoldMs: number;
  idleMs: number;
  finishedMs: number;
  /** How long a room waits for somebody to come back once every person has gone. */
  abandonedMs: number;
  /** A room nobody ever connected to. */
  unusedMs: number;
  maxRooms: number;
  /** Open rooms made from one address. A whole hostel can share one, so this is generous. */
  maxRoomsPerAddress: number;
  /** Rearranging is free under the rules. Past this many in one turn it is a script. */
  freeMovesPerTurn: number;
  intentsPerSecond: number;
  strikes: number;
  /** Per address and minute. */
  limits: { create: number; join: number; record: number; connect: number };
  /** Events sent on resume. A longer gap gets the view alone. */
  maxTail: number;
  trustedIpHeader: string | null;
  webRoot: string | null;
  logger: boolean;
  newSeed: () => string;
  /** Milliseconds a bot takes, from and to, so that people can follow it. */
  botPace: Pace;
  /** Seeds a bot's moods. Never related to the game's own seed. */
  newBotSeed: () => number;
  /** Overrides under the host's settings. For tests only. */
  rules: Partial<RulesConfig>;
}

export const defaults = (): ServerOptions => ({
  sessionSecret: randomBytes(32).toString('hex'),
  sessionMs: 12 * 60 * MINUTE,
  reactionHoldMs: 700,
  seatHoldMs: 2 * MINUTE,
  idleMs: 120 * MINUTE,
  finishedMs: 30 * MINUTE,
  abandonedMs: 20 * MINUTE,
  unusedMs: 5 * MINUTE,
  maxRooms: 1000,
  maxRoomsPerAddress: 30,
  freeMovesPerTurn: 60,
  intentsPerSecond: 20,
  strikes: 5,
  limits: { create: 10, join: 40, record: 60, connect: 120 },
  maxTail: 200,
  trustedIpHeader: null,
  webRoot: null,
  logger: false,
  newSeed: () => randomBytes(16).toString('hex'),
  botPace: { move: [1200, 2500], answer: [800, 2000] },
  newBotSeed: () => randomInt(2 ** 31),
  rules: {},
});
