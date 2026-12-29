import { z } from 'zod';
import { ActionName, MAX_DECKS } from './cards.js';

/** Brief 3.12, as amended by docs/rulings.md. Every default here is the shipped rule. */
export const RulesConfig = z.object({
  winCheck: z.enum(['immediate', 'ownTurnOnly']),
  setsToWin: z.number().int().min(1).max(5),
  /** Crore you must also have in your bank to win (rulings G1). 0: complete sets alone win, as in the printed game. */
  moneyToWin: z.number().int().min(0).max(50),
  /** true: any overpayment is legal. false: every card given must be needed. */
  allowOverpay: z.boolean(),
  /** false: an any-group wild can never be given as payment. true: only when giving everything. */
  anyWildPays: z.boolean(),
  /** What happens when no card can ever be drawn or played again. none: turns go on for ever. */
  stuckGame: z.enum(['tiebreak', 'none']),
  turnSeconds: z.number().int().min(10).max(600),
  /** Extensions allowed per turn, and the length of each. */
  extensions: z.number().int().min(0).max(5),
  extensionSeconds: z.number().int().min(5).max(120),
  nahiSeconds: z.number().int().min(3).max(120),
  paySeconds: z.number().int().min(10).max(600),
  afkSeconds: z.number().int().min(5).max(600),

  // Table options (rulings E). The defaults are the printed game, except that money is private (rulings F2).
  /** Decks shuffled together. */
  decks: z.number().int().min(1).max(MAX_DECKS),
  /** Action cards taken out of every deck. */
  without: z.array(ActionName).max(10),
  /** Cards dealt to each player. Never more than handLimit. */
  startHand: z.number().int().min(3).max(10),
  drawPerTurn: z.number().int().min(1).max(5),
  playsPerTurn: z.number().int().min(1).max(6),
  /** Cards you may keep at the end of your turn. */
  handLimit: z.number().int().min(5).max(12),
  /** Everyone plays with their hand face up. */
  openHands: z.boolean(),
  /** Banks lie face down: others see how many cards, never which, until they are paid out. */
  closedBanks: z.boolean(),
  /** 0: play until someone wins. Otherwise the tiebreaker decides after this many full rounds. */
  roundLimit: z.number().int().min(0).max(50),
});
export type RulesConfig = z.infer<typeof RulesConfig>;

export const DEFAULT_RULES: RulesConfig = Object.freeze({
  winCheck: 'immediate',
  setsToWin: 3,
  moneyToWin: 20,
  allowOverpay: true,
  anyWildPays: false,
  stuckGame: 'tiebreak',
  turnSeconds: 45,
  extensions: 1,
  extensionSeconds: 20,
  nahiSeconds: 12,
  paySeconds: 45,
  afkSeconds: 30,
  decks: 1,
  without: [],
  startHand: 5,
  drawPerTurn: 2,
  playsPerTurn: 3,
  handLimit: 7,
  openHands: false,
  closedBanks: true,
  roundLimit: 0,
});

/** What a player may never start a game with: more cards than the table lets them keep. */
export const settleRules = (rules: RulesConfig): RulesConfig => ({
  ...rules,
  startHand: Math.min(rules.startHand, rules.handLimit),
  without: ActionName.options.filter((a) => rules.without.includes(a)),
});

/** Ready-made tables. Each is the printed game plus these changes; the host can then change anything. */
export const MODES = [
  { id: 'classic', label: 'Classic', text: 'The normal game. Get 3 complete sets and 20 crore in your bank to win.', rules: {} },
  { id: 'jaldi', label: 'Quick', text: 'Get 2 complete sets and 10 crore to win. Short turns, 15 rounds at most.', rules: { setsToWin: 2, moneyToWin: 10, turnSeconds: 30, roundLimit: 15 } },
  { id: 'khula', label: 'Open cards', text: 'Everyone can see everyone else\'s cards.', rules: { openHands: true } },
  { id: 'band', label: 'Open money', text: 'Everyone can see how much money each player has.', rules: { closedBanks: false } },
  { id: 'bada', label: 'Big', text: 'Two decks. Get 4 complete sets and 20 crore to win.', rules: { decks: 2, setsToWin: 4, startHand: 7, handLimit: 9 } },
  { id: 'toofan', label: 'Fast', text: 'Draw 3 cards and play 4 every turn.', rules: { drawPerTurn: 3, playsPerTurn: 4, startHand: 7, handLimit: 9 } },
  { id: 'shanti', label: 'Friendly', text: 'Nobody can steal or swap properties.', rules: { without: ['kabza', 'chori', 'adlaBadli'] } },
] as const satisfies readonly { id: string; label: string; text: string; rules: Partial<RulesConfig> }[];
export type ModeId = (typeof MODES)[number]['id'];

/** The printed limits. A game in play reads its own config instead. */
export const HAND_LIMIT = 7;
export const PLAYS_PER_TURN = 3;
export const HOUSE_RENT = 3;
export const HOTEL_RENT = 4;
