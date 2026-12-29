import { z } from 'zod';
import { GameRecord } from './actions.js';
import { RulesConfig } from './config.js';
import { RoomCode } from './wire.js';

export const PlayerName = z.string().trim().min(1).max(20);
/** Random, made on the device, never sent to anyone but the server. */
export const PlayerId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/** POST /api/rooms and POST /api/rooms/:code/join */
export const JoinRequest = z.object({ name: PlayerName, playerId: PlayerId });
export type JoinRequest = z.infer<typeof JoinRequest>;
export const JoinResponse = z.object({ code: RoomCode, token: z.string() });
export type JoinResponse = z.infer<typeof JoinResponse>;

/** What the host may change before the game starts. */
export const RoomSettings = RulesConfig.pick({
  setsToWin: true, moneyToWin: true, turnSeconds: true, nahiSeconds: true, allowOverpay: true,
  decks: true, without: true, startHand: true, drawPerTurn: true, playsPerTurn: true, handLimit: true,
  openHands: true, closedBanks: true, roundLimit: true,
}).extend({
  allowSubstitutes: z.boolean(),
  /** Closed table: nobody new can sit down, even with the link. */
  locked: z.boolean(),
});
export type RoomSettings = z.infer<typeof RoomSettings>;

export const RoomMember = z.object({
  /** Join order. Not the seat: seats are drawn when the game starts. */
  index: z.number().int().min(0).max(4),
  name: PlayerName,
  ready: z.boolean(),
  connected: z.boolean(),
  host: z.boolean(),
  you: z.boolean(),
  /** Played by the server. Always ready and connected. */
  bot: z.boolean(),
  /** null until a game starts. */
  seat: z.number().int().min(0).max(4).nullable(),
});
export type RoomMember = z.infer<typeof RoomMember>;

export const RoomView = z.object({
  code: RoomCode,
  status: z.enum(['lobby', 'playing', 'finished']),
  members: z.array(RoomMember).max(5),
  settings: RoomSettings,
  gameNumber: z.number().int().min(0),
});
export type RoomView = z.infer<typeof RoomView>;

export const LobbyAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), ready: z.boolean() }),
  z.object({ type: z.literal('settings'), settings: RoomSettings.partial() }),
  /** Host only, in the lobby. The server names the bot. A person who joins a full table takes a bot's chair. */
  z.object({ type: z.literal('addBot') }),
  z.object({ type: z.literal('removeBot'), index: z.number().int().min(0).max(4) }),
  z.object({ type: z.literal('start') }),
  /** Same members, new seed. Host only, once the game is over. */
  z.object({ type: z.literal('rematch') }),
  z.object({ type: z.literal('backToLobby') }),
  z.object({ type: z.literal('leave') }),
]);
export type LobbyAction = z.infer<typeof LobbyAction>;

export const ROOM_ERRORS = [
  'roomNotFound', 'roomFull', 'gameRunning', 'nameTaken', 'notHost', 'notReady', 'tooFewPlayers',
  'roomLocked', 'badRequest', 'sessionExpired', 'openedElsewhere', 'tooManyRequests', 'serverRestarting',
] as const;
export const RoomError = z.enum(ROOM_ERRORS);
export type RoomError = z.infer<typeof RoomError>;

/** GET /api/rooms/:code/record, session token as a Bearer header, once the game is over. */
export const RecordResponse = z.object({
  gameNumber: z.number().int().min(1),
  record: GameRecord,
  seat: z.number().int().min(0).max(4),
  /** The other seats. `key` is the same whenever these two devices meet, in any room. */
  pairs: z.array(z.object({ seat: z.number().int().min(0).max(4), name: z.string(), key: z.string() })),
});
export type RecordResponse = z.infer<typeof RecordResponse>;

/**
 * Socket.IO event names. Connect with auth { token, lastSeq }.
 * client to server: 'intent' ClientMessage, 'lobby' LobbyAction
 * server to client: 'msg' ServerMessage, 'room' RoomView, 'roomError' { code: RoomError }
 */
export const SOCKET_EVENTS = { intent: 'intent', lobby: 'lobby', msg: 'msg', room: 'room', roomError: 'roomError' } as const;
