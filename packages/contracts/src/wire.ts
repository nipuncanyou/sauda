import { z } from 'zod';
import { PlayerAction, RejectCode } from './actions.js';
import { CardId } from './cards.js';
import { RulesConfig } from './config.js';
import { GameEvent } from './events.js';
import { Pending, Phase, PlayerState, Seat, TurnState } from './state.js';

export const RoomCode = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/);

/** A player as others see them: a hand is a count, and ids only when hands are open. */
export const PublicPlayer = PlayerState.omit({ hand: true, id: true }).extend({
  handCount: z.number().int().min(0),
  /** null unless hands are open. */
  hand: z.array(CardId).nullable(),
  /** Always true. `bank` is empty for a rival whose bank is closed. */
  bankCount: z.number().int().min(0),
});
export type PublicPlayer = z.infer<typeof PublicPlayer>;

/** Built on the server for one seat. No seed, no generator state, no draw pile contents. */
export const StateView = z.object({
  version: z.number(),
  you: Seat,
  hand: z.array(CardId),
  config: RulesConfig,
  players: z.array(PublicPlayer),
  turn: TurnState,
  phase: Phase,
  pending: Pending.nullable(),
  drawCount: z.number().int(),
  discardCount: z.number().int(),
  discardTop: CardId.nullable(),
  winner: Seat.nullable(),
  /** Filled only when the game is over. */
  reveal: z.object({ seed: z.string(), hands: z.array(z.array(CardId)) }).nullable(),
});
export type StateView = z.infer<typeof StateView>;

export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('intent'), clientSeq: z.number().int().min(1), action: PlayerAction }),
  z.object({ type: z.literal('resume'), token: z.string().max(512), lastSeq: z.number().int().min(-1) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export const ServerMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('update'), seq: z.number(), events: z.array(GameEvent), stateView: StateView, now: z.number() }),
  z.object({ type: z.literal('ack'), clientSeq: z.number() }),
  z.object({ type: z.literal('reject'), clientSeq: z.number(), code: RejectCode, detail: z.string().optional() }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;
