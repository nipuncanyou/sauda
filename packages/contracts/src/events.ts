import { z } from 'zod';
import { CardId, Group } from './cards.js';

const S = z.number().int().min(0).max(4);
const meta = { seq: z.number().int().min(0), at: z.number() };
const ev = <T extends string, P extends z.ZodRawShape>(type: T, shape: P) => z.object({ ...meta, type: z.literal(type), ...shape });

export const EndReason = z.enum(['ended', 'timeout']);

/** Ordered facts. The log is the replay script, the animation script and the readable history. */
export const GameEvent = z.discriminatedUnion('type', [
  ev('dealt', { seats: z.array(S), perPlayer: z.number() }),
  ev('turnStarted', { seat: S, turn: z.number() }),
  /** `cards` is redacted to [] for everyone but `seat`; `count` is always true. */
  ev('drew', { seat: S, count: z.number(), cards: z.array(CardId) }),
  ev('reshuffled', { count: z.number() }),
  /** `card` is null for everyone but `seat` when banks are closed. */
  ev('banked', { seat: S, card: CardId.nullable() }),
  ev('laidProperty', { seat: S, card: CardId, group: Group }),
  ev('movedWild', { seat: S, card: CardId, from: Group, to: Group }),
  ev('built', { seat: S, card: CardId, setId: z.string(), building: z.enum(['house', 'hotel']) }),
  ev('movedBuildings', { seat: S, fromSet: z.string(), toSet: z.string() }),
  /** Any action or rent card except nahi. `cards[0]` is the card; doubles follow a rent card. */
  ev('playedAction', { seat: S, cards: z.array(CardId), targets: z.array(S), group: Group.nullable() }),
  ev('charged', { seat: S, by: S, amount: z.number(), reason: z.enum(['rent', 'vasooli', 'shagun']) }),
  /** `against` is the player whose card or nahi this answers. */
  ev('nahi', { seat: S, against: S, card: CardId }),
  /** The played card ended up doing nothing to `seat`. */
  ev('cancelled', { seat: S, by: S }),
  ev('accepted', { seat: S, by: S, auto: z.boolean() }),
  ev('paid', { seat: S, to: S, due: z.number(), total: z.number(), cards: z.array(CardId), auto: z.boolean() }),
  ev('stole', { seat: S, from: S, card: CardId }),
  ev('swapped', { seat: S, with: S, gave: CardId, took: CardId }),
  ev('tookSet', { seat: S, from: S, group: Group, cards: z.array(CardId) }),
  ev('setCompleted', { seat: S, group: Group }),
  ev('setBroken', { seat: S, group: Group }),
  ev('discarded', { seat: S, cards: z.array(CardId), auto: z.boolean() }),
  ev('extended', { seat: S, deadline: z.number() }),
  ev('turnEnded', { seat: S, reason: EndReason }),
  ev('connection', { seat: S, connected: z.boolean() }),
  /** `by`: enough full sets, the tiebreaker of a game that could not go on, or the round limit. */
  ev('won', { seat: S, groups: z.array(Group), by: z.enum(['sets', 'tiebreak', 'rounds']), /** In the winner's bank, when the table asks for money too. */ money: z.number().int().optional() }),
]);
export type GameEvent = z.infer<typeof GameEvent>;
export type GameEventType = GameEvent['type'];
