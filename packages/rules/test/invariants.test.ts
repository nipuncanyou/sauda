import type { GameState } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { checkInvariants } from '../src/index.js';
import { act, cash, GEHRA, LAAL, MITTI, prop, run, table } from './helper.js';

const base = () => structuredClone(table({ seats: [
  { hand: [cash(1)], bank: [cash(2), cash(4)], sets: [{ group: 'laal', cards: LAAL, house: act('makan'), hotel: act('hotel') }, { group: 'gehra', cards: [prop('mum')] }] },
  { hand: [act('chori')], sets: [{ group: 'mitti', cards: [prop('kan')] }] },
] }));
const pending = () => structuredClone(run(base(), { type: 'endTurn', seat: 0 }, { type: 'draw', seat: 1 },
  { type: 'chori', seat: 1, card: act('chori'), target: 0, take: prop('mum') })) as GameState;

/** Breaks a good state in one way and expects a complaint about it. */
const cases: [string, () => GameState, (s: GameState) => void, RegExp][] = [
  ['a lost card', base, (s) => { s.drawPile.pop(); }, /missing/],
  ['a copied card', base, (s) => { s.discard.push(cash(1)); }, /two places/],
  ['an unknown card', base, (s) => { s.discard.push('constructor'); }, /unknown/],
  ['a wrong seat', base, (s) => { s.players[1]!.seat = 0; }, /says seat/],
  ['a big hand off turn', base, (s) => { s.players[1]!.hand.push(...s.drawPile.splice(0, 7)); }, /outside their turn/],
  ['connection flags', base, (s) => { s.players[0]!.connected = false; }, /disagree/],
  ['property in a bank', base, (s) => { s.players[0]!.bank.push(s.players[0]!.sets[1]!.cards.pop()!); }, /is in bank/],
  ['an overfull set', base, (s) => { s.players[0]!.sets[0]!.cards.push(...s.players[0]!.sets.pop()!.cards); }, /holds more/],
  ['an empty set', base, (s) => { s.players[0]!.hand.push(s.players[0]!.sets[1]!.cards.pop()!); }, /is empty/],
  ['a wrong group', base, (s) => { s.players[0]!.sets[1]!.group = 'hara'; }, /cannot be hara/],
  ['a building that is not one', base, (s) => { const p = s.players[0]!; [p.sets[0]!.house, p.bank[0]] = [p.bank[0]!, p.sets[0]!.house!]; }, /not a makan/],
  ['a hotel alone', base, (s) => { const set = s.players[0]!.sets[0]!; s.discard.push(set.house!); set.house = null; }, /no house/],
  ['a building on rail', base, (s) => { const p = s.players[0]!; p.sets[0]!.group = 'rail'; }, /has a building/],
  ['two part sets', base, (s) => { const p = s.players[0]!; p.sets.push({ id: 's0', group: 'gehra', cards: s.drawPile.splice(s.drawPile.indexOf(prop('del')), 1), house: null, hotel: null }); }, /two part sets/],
  ['a set id used twice', base, (s) => { s.players[0]!.sets[1]!.id = 's1'; }, /used twice/],
  ['a set id from nowhere', base, (s) => { s.players[0]!.sets[1]!.id = 's77'; }, /never issued/],
  ['too many plays', base, (s) => { s.turn.playsUsed = 4; }, /playsUsed/],
  ['a phase with no card pending', base, (s) => { s.phase = 'payment'; }, /does not fit phase/],
  ['a clock running in a reaction', pending, (s) => { s.turn.deadline = 1; }, /turn clock/],
  ['drawn before drawing', base, (s) => { s.phase = 'awaitDraw'; }, /drawn is/],
  ['a winner in play', base, (s) => { s.winner = 0; }, /winner does not fit/],
  ['a game over without the sets', base, (s) => { s.winner = 0; s.phase = 'over'; s.turn.deadline = null; }, /lacks/],
  ['a missed win', base, (s) => { s.config.setsToWin = 1; }, /missed/],
  ['a foreign source', pending, (s) => { s.pending!.source = 0; }, /active player/],
  ['a pending card elsewhere', pending, (s) => { s.pending!.cards = [cash(1)]; }, /not in the discard/],
  ['nobody to wait for', pending, (s) => { s.pending!.targets[0]!.status = 'accepted'; }, /waits on nobody/],
  ['paying during a reaction', pending, (s) => { s.pending!.targets[0]!.status = 'paying'; }, /is paying in phase/],
  ['a target that is the source', pending, (s) => { s.pending!.targets[0]!.seat = 1; }, /not an opponent/],
  ['a target with no clock', pending, (s) => { s.pending!.targets[0]!.deadline = null; }, /wrong clock/],
  ['a turn for nobody', base, (s) => { s.turn.seat = 3; }, /missing seat/],
  ['a gap in the log', base, (s) => { s.log.push({ seq: 5, at: 0, type: 'reshuffled', count: 1 }); }, /has seq/],
];

const paid = (over: object) => (s: GameState) => {
  s.config.allowOverpay = false;
  s.log.push({ seq: 0, at: 0, type: 'paid', seat: 0, to: 1, due: 5, total: 5, cards: [cash(5)], auto: false, ...over });
};

describe('checkInvariants', () => {
  it('passes good states', () => {
    expect(checkInvariants(base())).toEqual([]);
    expect(checkInvariants(pending())).toEqual([]);
    expect(checkInvariants(table({ config: { setsToWin: 1, winCheck: 'ownTurnOnly' }, seats: [{}, { sets: [{ group: 'mitti', cards: MITTI }] }] }))).toEqual([]);
    expect(GEHRA).toHaveLength(2);
  });
  it.each(cases)('finds %s', (_, make, spoil, message) => {
    const s = make();
    spoil(s);
    expect(checkInvariants(s).join('\n')).toMatch(message);
  });
  it.each([
    ['a total that is not the printed values', { total: 6 }, /printed values/],
    ['a short payment', { total: 4, cards: [cash(4)] }, /short/],
    ['a payment too large, when that is ruled out', { total: 6, cards: [cash(5), cash(1)] }, /too large/],
  ])('finds %s', (_, over, message) => {
    const s = base();
    paid(over)(s);
    expect(checkInvariants(s).join('\n')).toMatch(message);
  });
  it('R2: allows a large payment by default', () => {
    const s = base();
    paid({ total: 6, cards: [cash(5), cash(1)] })(s);
    s.config.allowOverpay = true;
    expect(checkInvariants(s)).toEqual([]);
  });
});
