import {
  ACTION_INFO, DEFAULT_RULES, MODES, RoomSettings,
  type RoomSettings as Settings, type RulesConfig,
} from '@sauda/contracts';

/** What a room may set. PHRASE below must name every one, so a new option cannot be forgotten. */
type Rules = Omit<Settings, 'allowSubstitutes' | 'locked'>;

const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const word = (n: number) => NUMBER[n] ?? String(n);
const cards = (n: number) => (n === 1 ? 'card' : 'cards');

export const PHRASE: { [K in keyof Rules]: (v: Rules[K]) => string } = {
  setsToWin: (n) => `${word(n)} ${n === 1 ? 'set wins' : 'sets win'}`,
  moneyToWin: (n) => (n ? `${n} crore in the bank to win` : 'No money needed to win'),
  decks: (n) => (n === 1 ? 'One deck' : `${word(n)} decks`),
  openHands: (on) => (on ? 'Everyone can see everyone\'s cards' : 'Cards in hand are hidden'),
  closedBanks: (on) => (on ? 'Money is hidden' : 'Everyone can see everyone\'s money'),
  startHand: (n) => `${word(n)} cards dealt`,
  drawPerTurn: (n) => `Take ${word(n).toLowerCase()} ${cards(n)} each turn`,
  playsPerTurn: (n) => `Play ${word(n).toLowerCase()} ${cards(n)} each turn`,
  handLimit: (n) => `Keep up to ${word(n).toLowerCase()} ${cards(n)}`,
  without: (xs) => (xs.length ? `Without ${xs.map((a) => `\u201c${ACTION_INFO[a].label}\u201d`).join(', ')}` : 'Every card is in'),
  roundLimit: (n) => (n ? `${n} rounds at most` : 'No round limit'),
  allowOverpay: (on) => (on ? 'No change given' : 'You may not pay too much'),
  turnSeconds: (n) => `${n} seconds for a turn`,
  nahiSeconds: (n) => `${n} seconds to say no`,
};
const KEYS = Object.keys(PHRASE) as (keyof Rules)[];

export const rulesIn = (from: Settings | RulesConfig): Rules => Object.fromEntries(KEYS.map((k) => [k, from[k]])) as Rules;
export const STANDARD: Settings = { ...rulesIn(DEFAULT_RULES), allowSubstitutes: false, locked: false };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const modeRules = (id: string): Rules => ({ ...rulesIn(DEFAULT_RULES), ...MODES.find((m) => m.id === id)?.rules });

/** The ready-made table these rules are, or null when someone changed something. */
export const modeOf = (rules: Settings | RulesConfig) =>
  MODES.find((m) => KEYS.every((k) => same(rules[k], modeRules(m.id)[k]))) ?? null;

/** What is different from the printed game, a phrase each. */
export const changes = (rules: Settings | RulesConfig, from: Rules = rulesIn(DEFAULT_RULES)): string[] =>
  KEYS.filter((k) => !same(rules[k], from[k])).map((k) => (PHRASE[k] as (v: unknown) => string)(rules[k]));

export function rulesLine(config: Settings | RulesConfig): string {
  const mode = modeOf(config);
  if (mode?.id === 'classic') return 'Classic. 3 sets and 20 crore win';
  return `${mode?.label ?? 'Custom'}. ${changes(config).slice(0, 3).join('. ')}`;
}

export interface SavedTable { name: string; settings: Settings }
const LAST = 'sauda.setup3'; // winning takes money too, so older saves are left behind
const SAVED = 'sauda.tables';
/** Old saves may miss an option or hold one that is no longer allowed. */
const tidy = (x: unknown): Settings | null => {
  const r = RoomSettings.safeParse({ ...STANDARD, ...(x as object) });
  return r.success ? r.data : null;
};
const load = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
export const lastSetup = (): Settings | null => { const x = load(LAST); return x ? tidy(x) : null; };
export const keepSetup = (s: Settings) => localStorage.setItem(LAST, JSON.stringify(s));
export const savedTables = (): SavedTable[] => {
  const xs = load(SAVED);
  return Array.isArray(xs) ? xs.flatMap((x: SavedTable) => { const s = tidy(x?.settings); return s && typeof x.name === 'string' ? [{ name: x.name, settings: s }] : []; }) : [];
};
export const saveTable = (t: SavedTable) => localStorage.setItem(SAVED, JSON.stringify([...savedTables().filter((x) => x.name !== t.name), t].slice(-8)));
export const dropTable = (name: string) => localStorage.setItem(SAVED, JSON.stringify(savedTables().filter((x) => x.name !== name)));
