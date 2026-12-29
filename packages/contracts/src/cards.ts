import { z } from 'zod';

export const GROUPS = [
  'mitti', 'aasman', 'gulabi', 'santri', 'laal', 'peela', 'hara', 'gehra', 'rail', 'seva',
] as const;
export const Group = z.enum(GROUPS);
export type Group = z.infer<typeof Group>;

export const ACTION_NAMES = [
  'kabza', 'nahi', 'chori', 'adlaBadli', 'vasooli', 'shagun', 'chalo', 'makan', 'hotel', 'doGuna',
] as const;
export const ActionName = z.enum(ACTION_NAMES);
export type ActionName = z.infer<typeof ActionName>;

export const CardId = z.string().min(1).max(40);
export type CardId = z.infer<typeof CardId>;

const base = { id: CardId, value: z.number().int().min(0).max(10) };
export const Card = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('money') }),
  z.object({ ...base, kind: z.literal('property'), group: Group, city: z.string() }),
  /** `groups` holds two groups, or all ten for the any-group wild. */
  z.object({ ...base, kind: z.literal('wild'), groups: z.array(Group).min(2), any: z.boolean() }),
  z.object({ ...base, kind: z.literal('rent'), groups: z.array(Group).min(2), any: z.boolean() }),
  z.object({ ...base, kind: z.literal('action'), action: ActionName }),
]);
export type Card = z.infer<typeof Card>;

export interface GroupInfo {
  group: Group;
  label: string;
  size: number;
  bank: number;
  /** Rent by number of cards held: rent[0] is one card. */
  rent: readonly number[];
  buildable: boolean;
  cities: readonly (readonly [slug: string, name: string])[];
}

const info = (
  group: Group, label: string, bank: number, rent: readonly number[],
  cities: GroupInfo['cities'], buildable = true,
): GroupInfo => ({ group, label, size: rent.length, bank, rent, buildable, cities });

/** Brief 3.2. The single source for the engine, the card faces and the rules sheet. */
export const GROUP_INFO: Readonly<Record<Group, GroupInfo>> = {
  mitti: info('mitti', 'Brown', 1, [1, 2], [['kan', 'Kanpur'], ['pat', 'Patna']]),
  aasman: info('aasman', 'Light blue', 1, [1, 2, 3],
    [['deh', 'Dehradun'], ['bhu', 'Bhubaneswar'], ['guw', 'Guwahati']]),
  gulabi: info('gulabi', 'Pink', 2, [1, 2, 4],
    [['var', 'Varanasi'], ['amr', 'Amritsar'], ['ind', 'Indore']]),
  santri: info('santri', 'Orange', 2, [1, 3, 5],
    [['luc', 'Lucknow'], ['cha', 'Chandigarh'], ['sur', 'Surat']]),
  laal: info('laal', 'Red', 3, [2, 3, 6], [['jai', 'Jaipur'], ['goa', 'Goa'], ['koc', 'Kochi']]),
  peela: info('peela', 'Yellow', 3, [2, 4, 6],
    [['kol', 'Kolkata'], ['pun', 'Pune'], ['ahm', 'Ahmedabad']]),
  hara: info('hara', 'Green', 4, [2, 4, 7],
    [['ben', 'Bengaluru'], ['hyd', 'Hyderabad'], ['che', 'Chennai']]),
  gehra: info('gehra', 'Dark blue', 4, [3, 8], [['mum', 'Mumbai'], ['del', 'New Delhi']]),
  rail: info('rail', 'Railway', 2, [1, 2, 3, 4],
    [['raj', 'Rajdhani Express'], ['sha', 'Shatabdi Express'], ['van', 'Vande Bharat'], ['dec', 'Deccan Queen']],
    false),
  seva: info('seva', 'Utility', 2, [1, 2], [['bij', 'Electricity Board'], ['jal', 'Water Board']], false),
};

/** Brief 3.8. The keys are internal; players only ever see `label` and `text`, in plain English (rulings F1). */
export const ACTION_INFO: Readonly<Record<ActionName, { label: string; copies: number; value: number; text: string }>> = {
  kabza: { label: 'Steal a set', copies: 2, value: 5, text: 'Take one complete set from another player, with any house and hotel on it.' },
  nahi: { label: 'Say no', copies: 3, value: 4, text: 'Play this when someone uses a card against you. It cancels that card for you.' },
  chori: { label: 'Steal a property', copies: 3, value: 3, text: 'Take one property from another player. You cannot take from a complete set.' },
  adlaBadli: { label: 'Swap properties', copies: 3, value: 3, text: 'Give one of your properties and take one from another player. Neither can be from a complete set.' },
  vasooli: { label: 'Collect 5 crore', copies: 3, value: 3, text: 'Choose one player. They pay you 5 crore.' },
  shagun: { label: 'Everyone pays you 2', copies: 3, value: 2, text: 'Every other player pays you 2 crore.' },
  chalo: { label: 'Draw 2 cards', copies: 10, value: 1, text: 'Take 2 more cards from the pile.' },
  makan: { label: 'House', copies: 3, value: 3, text: 'Put it on a complete set. Rent for that set goes up by 3 crore. Not for Railway or Utility.' },
  hotel: { label: 'Hotel', copies: 2, value: 4, text: 'Put it on a complete set that already has a house. Rent goes up by 4 crore more.' },
  doGuna: { label: 'Double the rent', copies: 2, value: 1, text: 'Play it together with a rent card. The rent is doubled.' },
};

const two = (n: number) => String(n).padStart(2, '0');

function buildDeck(): Card[] {
  const deck: Card[] = [];
  for (const [value, copies] of [[1, 6], [2, 5], [3, 3], [4, 3], [5, 2], [10, 1]] as const) {
    for (let i = 1; i <= copies; i++) deck.push({ id: `cash-${two(value)}-${two(i)}`, kind: 'money', value });
  }
  for (const group of GROUPS) {
    const g = GROUP_INFO[group];
    for (const [slug, city] of g.cities) {
      deck.push({ id: `prop-${slug}-01`, kind: 'property', value: g.bank, group, city });
    }
  }
  const wilds: [Group, Group, number, number][] = [
    ['mitti', 'aasman', 1, 1],
    ['aasman', 'rail', 1, 4], // brief says 1; owner ruled 4, as printed (rulings R1)
    ['gulabi', 'santri', 2, 2], ['laal', 'peela', 2, 3], ['gehra', 'hara', 1, 4],
    ['hara', 'rail', 1, 4], ['rail', 'seva', 1, 2],
  ];
  for (const [a, b, copies, value] of wilds) {
    for (let i = 1; i <= copies; i++) {
      deck.push({ id: `wild-${a}-${b}-${two(i)}`, kind: 'wild', value, groups: [a, b], any: false });
    }
  }
  for (let i = 1; i <= 2; i++) deck.push({ id: `wild-any-${two(i)}`, kind: 'wild', value: 0, groups: [...GROUPS], any: true });
  // The brief gives neither pairings nor values for rent cards; both are as printed (rulings R5).
  const rents: [Group, Group][] = [
    ['mitti', 'aasman'], ['gulabi', 'santri'], ['laal', 'peela'], ['hara', 'gehra'], ['rail', 'seva'],
  ];
  for (const [a, b] of rents) {
    for (let i = 1; i <= 2; i++) deck.push({ id: `rent-${a}-${b}-${two(i)}`, kind: 'rent', value: 1, groups: [a, b], any: false });
  }
  for (let i = 1; i <= 3; i++) deck.push({ id: `rent-any-${two(i)}`, kind: 'rent', value: 3, groups: [...GROUPS], any: true });
  for (const action of ACTION_NAMES) {
    const a = ACTION_INFO[action];
    for (let i = 1; i <= a.copies; i++) deck.push({ id: `act-${action.toLowerCase()}-${two(i)}`, kind: 'action', value: a.value, action });
  }
  return deck;
}

/** One deck: all 106 cards in canonical (unshuffled) order. */
export const DECK: readonly Card[] = Object.freeze(buildDeck());

export const MAX_DECKS = 3;
const built = new Map<number, readonly Card[]>();
/** One to three decks together. The first keeps the plain ids; the others end in -d2 and -d3. */
export function deckOf(decks: number, without: readonly ActionName[] = []): readonly Card[] {
  let deck = built.get(decks);
  if (!deck) {
    deck = Object.freeze(Array.from({ length: decks }, (_, i) => DECK.map((c) => (i === 0 ? c : { ...c, id: `${c.id}-d${i + 1}` }))).flat());
    built.set(decks, deck);
  }
  // Only whole decks are kept: there are a thousand ways to leave cards out.
  return without.length ? deck.filter((c) => c.kind !== 'action' || !without.includes(c.action)) : deck;
}

/** Every card that can ever be in play, by id. */
export const CARDS: Readonly<Record<CardId, Card>> = Object.freeze(Object.fromEntries(deckOf(MAX_DECKS).map((c) => [c.id, c])));

export function card(id: CardId): Card {
  const c = CARDS[id];
  if (!c) throw new Error(`unknown card ${id}`);
  return c;
}
