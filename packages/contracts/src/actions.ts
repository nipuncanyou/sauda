import { z } from 'zod';
import { CardId, Group } from './cards.js';
import { RulesConfig } from './config.js';

const S = z.number().int().min(0).max(4);
const SetRef = z.string().regex(/^s\d+$/);
const a = <T extends string, P extends z.ZodRawShape>(type: T, shape: P) => z.object({ type: z.literal(type), seat: S, ...shape });

/** Everything a player can do. `seat` is stamped by the server from the session, never trusted from the wire. */
export const PlayerAction = z.discriminatedUnion('type', [
  a('draw', {}),
  a('bank', { card: CardId }),
  a('layProperty', { card: CardId, group: Group }),
  a('moveWild', { card: CardId, group: Group }),
  a('moveBuildings', { fromSet: SetRef, toSet: SetRef }),
  a('build', { card: CardId, setId: SetRef }),
  a('chalo', { card: CardId }),
  a('kabza', { card: CardId, target: S, setId: SetRef }),
  a('chori', { card: CardId, target: S, take: CardId }),
  a('adlaBadli', { card: CardId, target: S, take: CardId, give: CardId }),
  a('vasooli', { card: CardId, target: S }),
  a('shagun', { card: CardId }),
  /** `target` is required for an any-group rent card and must be null for a two-group one. */
  a('rent', { card: CardId, group: Group, doubles: z.array(CardId).max(2), target: S.nullable() }),
  /** `against`: for a target, the seat that played the card; for that seat, the target whose nahi it answers. */
  a('nahi', { card: CardId, against: S }),
  /** Let it stand: the card played against you, or the nahi played against your card. */
  a('accept', { against: S }),
  a('pay', { cards: z.array(CardId).max(318) }),
  a('discard', { cards: z.array(CardId).min(1).max(318) }),
  a('extend', {}),
  a('endTurn', {}),
]);
export type PlayerAction = z.infer<typeof PlayerAction>;

/** Issued only by the server. */
export const SystemAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('timeout') }),
  z.object({ type: z.literal('connection'), seat: S, connected: z.boolean() }),
]);
export type SystemAction = z.infer<typeof SystemAction>;

export const Action = z.union([PlayerAction, SystemAction]);
export type Action = z.infer<typeof Action>;

export const REJECT_CODES = [
  'gameOver', 'notYourTurn', 'wrongPhase', 'noPlaysLeft', 'cardNotInHand', 'cardNotYours',
  'wrongCard', 'notBankable', 'illegalGroup', 'illegalTarget', 'setIncomplete', 'setComplete',
  'setNotFound', 'cannotBuildHere', 'noPropertyInGroup', 'notAwaitingYou', 'duplicateCard',
  'cardHasNoValue', 'hotelNeedsHouse', 'underpay', 'overpay', 'wrongDiscardCount',
  'noExtensionsLeft', 'nothingExpired', 'noChange',
] as const;
export const RejectCode = z.enum(REJECT_CODES);
export type RejectCode = z.infer<typeof RejectCode>;

/** One line of a fixture or a stored game. `at` is ctx.now for that action. */
export const TimedAction = z.object({ at: z.number(), action: Action });
export type TimedAction = z.infer<typeof TimedAction>;

export const GameRecord = z.object({
  seed: z.string(),
  startedAt: z.number(),
  /** Games kept from before the money rule do not name it, and are replayed without it. */
  config: RulesConfig.partial({ moneyToWin: true }),
  players: z.array(z.object({ id: z.string(), name: z.string() })).min(2).max(5),
  actions: z.array(TimedAction),
  finalHash: z.string(),
});
export type GameRecord = z.infer<typeof GameRecord>;
