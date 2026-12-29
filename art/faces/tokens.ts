import type { Group } from '../../packages/contracts/src/cards.ts';

export const PAPER = '#F7F4EF';
export const INK = '#141110';
export const INDIGO = '#232C55';
export const BRASS = '#B8923F';
export const NOTE = '#EBE1CC';
export const WALNUT = '#3A2519';
/** Hairline round the card, so paper on paper still shows an edge. */
export const EDGE = '#A79C8C';

export const GROUP_COLOUR: Readonly<Record<Group, string>> = {
  mitti: '#8C4A2F', aasman: '#4A7C9B', gulabi: '#B5537A', santri: '#C1652B', laal: '#A83232',
  peela: '#C9A227', hara: '#2F6B4F', gehra: '#1F3A5F', rail: '#4A4A4A', seva: '#2E7D74',
};
/** The better of ink and paper on each group colour. Worst cases: aasman 4.2, gulabi 4.3, seva 4.5 to 1 (check.ts prints all). */
export const ON_COLOUR: Readonly<Record<Group, string>> = {
  mitti: PAPER, aasman: INK, gulabi: PAPER, santri: INK, laal: PAPER,
  peela: INK, hara: PAPER, gehra: PAPER, rail: PAPER, seva: PAPER,
};
