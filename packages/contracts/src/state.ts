import { z } from 'zod';
import { CardId, Group } from './cards.js';
import { RulesConfig } from './config.js';
import { GameEvent } from './events.js';

export const Seat = z.number().int().min(0).max(4);
export type Seat = z.infer<typeof Seat>;
export const SetId = z.string().regex(/^s\d+$/);
export type SetId = z.infer<typeof SetId>;

/**
 * One group of cards on the table. `cards` never exceeds the group size and may be
 * empty only while a house or hotel is left behind (rulings R4). Buildings earn rent
 * only while the set is full. A hotel never stands without its house.
 */
export const SetState = z.object({
  id: SetId,
  group: Group,
  cards: z.array(CardId),
  house: CardId.nullable(),
  hotel: CardId.nullable(),
});
export type SetState = z.infer<typeof SetState>;

export const PlayerState = z.object({
  seat: Seat,
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(24),
  hand: z.array(CardId),
  bank: z.array(CardId),
  sets: z.array(SetState),
  connected: z.boolean(),
  disconnectedAt: z.number().nullable(),
  /** Turns that ended by the clock. */
  timeouts: z.number().int().min(0),
});
export type PlayerState = z.infer<typeof PlayerState>;

export const Phase = z.enum(['awaitDraw', 'action', 'discard', 'reaction', 'payment', 'over']);
export type Phase = z.infer<typeof Phase>;

/**
 * One targeted player's side of the pending card.
 *   deciding  target may play nahi or accept        (window: `deadline`)
 *   countered target played nahi; source may answer (window: `deadline`)
 *   accepted  the card stands against this target
 *   cancelled the card does nothing to this target
 *   paying    owes `due`, choosing cards            (window: `deadline`)
 *   settled   paid, or had nothing to pay with
 */
export const TargetState = z.object({
  seat: Seat,
  status: z.enum(['deciding', 'countered', 'accepted', 'cancelled', 'paying', 'settled']),
  due: z.number().int().min(0),
  nahis: z.number().int().min(0),
  deadline: z.number().nullable(),
});
export type TargetState = z.infer<typeof TargetState>;

export const PendingEffect = z.discriminatedUnion('type', [
  z.object({ type: z.literal('charge'), reason: z.enum(['rent', 'vasooli', 'shagun']), amount: z.number().int().positive(), group: Group.nullable() }),
  z.object({ type: z.literal('kabza'), setId: SetId }),
  z.object({ type: z.literal('chori'), take: CardId }),
  z.object({ type: z.literal('adlaBadli'), take: CardId, give: CardId }),
]);
export type PendingEffect = z.infer<typeof PendingEffect>;

/** The played cards are already in the discard pile while this is open. */
export const Pending = z.object({
  source: Seat,
  cards: z.array(CardId).min(1),
  effect: PendingEffect,
  targets: z.array(TargetState).min(1),
  /** Milliseconds of the active player's turn left when the turn clock stopped. */
  turnMsLeft: z.number().min(0),
});
export type Pending = z.infer<typeof Pending>;

export const TurnState = z.object({
  number: z.number().int().min(1),
  seat: Seat,
  playsUsed: z.number().int().min(0).max(6),
  drawn: z.boolean(),
  startedAt: z.number(),
  /** Absolute time the turn expires. null while a pending card stops the clock. */
  deadline: z.number().nullable(),
  extensionsUsed: z.number().int().min(0),
  /** Turns in a row that ended with both piles empty and no card played (rulings R15). */
  dryTurns: z.number().int().min(0),
});
export type TurnState = z.infer<typeof TurnState>;

export const GameState = z.object({
  version: z.number().int().min(0),
  /** Secret until the game is over: it reveals every hand and the whole deck. */
  seed: z.string().min(1).max(64),
  rng: z.string(),
  config: RulesConfig,
  players: z.array(PlayerState).min(2).max(5),
  turn: TurnState,
  phase: Phase,
  pending: Pending.nullable(),
  /** Index 0 is the next card drawn. */
  drawPile: z.array(CardId),
  /** The last element is the top, visible card. */
  discard: z.array(CardId),
  nextSetId: z.number().int().min(1),
  winner: Seat.nullable(),
  log: z.array(GameEvent),
});
export type GameState = z.infer<typeof GameState>;
