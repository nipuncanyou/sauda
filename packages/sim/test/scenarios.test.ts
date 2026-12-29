/** Hand-worked positions. Expected results come from docs/rulings.md and the brief, never from the engine. */
import { legalActions, nextDeadline, rentFor, suggestPayment } from '@sauda/rules';
import { DECK, GROUPS } from '@sauda/contracts';
import { describe, expect, test } from 'vitest';
import { Play, table, T0, type SetSpec, type Setup } from './table.js';

const SANTRI = ['prop-luc-01', 'prop-cha-01', 'prop-sur-01'];
const LAAL = ['prop-jai-01', 'prop-goa-01', 'prop-koc-01'];
const GEHRA = ['prop-mum-01', 'prop-del-01'];
const MITTI = ['prop-kan-01', 'prop-pat-01'];

describe('rent', () => {
  test('a house and a hotel count only while the set is full', () => {
    const s = table([{ sets: [['laal', LAAL, 'act-makan-01', 'act-hotel-01'], ['santri', SANTRI.slice(0, 2), 'act-makan-02']] }, {}]);
    expect(rentFor(s, 0, 'laal')).toBe(13); // 6 + 3 + 4
    expect(rentFor(s, 0, 'santri')).toBe(3); // two cards, house idle
    expect(rentFor(s, 0, 'gulabi')).toBe(0);
  });
  test('two sets of one group: the better one is charged, not the sum', () => {
    const s = table([{ sets: [['laal', LAAL], ['laal', ['wild-laal-peela-01', 'wild-laal-peela-02']]] }, {}]);
    expect(rentFor(s, 0, 'laal')).toBe(6);
  });
  test('two do guna make it four times and use three plays', () => {
    const p = new Play(table([
      { hand: ['rent-hara-gehra-01', 'act-doguna-01', 'act-doguna-02'], sets: [['gehra', GEHRA]] },
      { bank: ['cash-10-01', 'cash-05-01'] },
    ]));
    p.do({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'gehra', doubles: ['act-doguna-01', 'act-doguna-02'], target: null });
    expect(p.s.turn.playsUsed).toBe(3);
    expect(p.s.pending!.effect).toMatchObject({ amount: 32 });
    p.do({ type: 'accept', seat: 1, against: 0 });
    expect(p.bank(0)).toEqual(['cash-05-01', 'cash-10-01']); // owes 32, has 15, loses 15
    expect(p.s.phase).toBe('action');
  });
  test('doubles need a play each', () => {
    new Play(table([{ hand: ['rent-hara-gehra-01', 'act-doguna-01'], sets: [['gehra', GEHRA]] }, { bank: ['cash-01-01'] }], { plays: 2 }))
      .no({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'gehra', doubles: ['act-doguna-01'], target: null }, 'noPlaysLeft')
      .do({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'gehra', doubles: [], target: null });
  });
  test('a two-group card takes no target, an any-group card needs one, and a group needs a card in it', () => {
    new Play(table([{ hand: ['rent-hara-gehra-01', 'rent-any-01'], sets: [['gehra', GEHRA]] }, { bank: ['cash-01-01'] }, {}]))
      .no({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'gehra', doubles: [], target: 1 }, 'illegalTarget')
      .no({ type: 'rent', seat: 0, card: 'rent-any-01', group: 'gehra', doubles: [], target: null }, 'illegalTarget')
      .no({ type: 'rent', seat: 0, card: 'rent-any-01', group: 'gehra', doubles: [], target: 0 }, 'illegalTarget')
      .no({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'hara', doubles: [], target: null }, 'noPropertyInGroup')
      .no({ type: 'rent', seat: 0, card: 'rent-hara-gehra-01', group: 'laal', doubles: [], target: null }, 'illegalGroup');
  });
  test('an empty set that still has its house is no property to charge for', () => {
    new Play(table([{ hand: ['rent-laal-peela-01'], sets: [['laal', [], 'act-makan-01']] }, { bank: ['cash-01-01'] }]))
      .no({ type: 'rent', seat: 0, card: 'rent-laal-peela-01', group: 'laal', doubles: [], target: null }, 'noPropertyInGroup');
  });
});

describe('nahi', () => {
  const start = () => new Play(table([
    { hand: ['act-shagun-01', 'act-nahi-01'] },
    { hand: ['act-nahi-02', 'act-nahi-03'], bank: ['cash-02-01', 'cash-02-02'] },
    { bank: ['cash-02-03', 'cash-02-04'] },
  ])).do({ type: 'shagun', seat: 0, card: 'act-shagun-01' });
  test('a chain: the last nahi decides, for that player only', () => {
    const p = start()
      .do({ type: 'nahi', seat: 1, card: 'act-nahi-02', against: 0 })
      .no({ type: 'accept', seat: 1, against: 0 }, 'notAwaitingYou', 'wrongPhase')
      .do({ type: 'nahi', seat: 0, card: 'act-nahi-01', against: 1 })
      .do({ type: 'nahi', seat: 1, card: 'act-nahi-03', against: 0 })
      .do({ type: 'accept', seat: 0, against: 1 });
    expect(p.status(1)).toBe('cancelled');
    expect(p.status(2)).toBe('deciding');
    p.do({ type: 'accept', seat: 2, against: 0 }).do({ type: 'pay', seat: 2, cards: ['cash-02-03'] });
    expect(p.bank(0)).toEqual(['cash-02-03']);
    expect(p.bank(1)).toEqual(['cash-02-01', 'cash-02-02']);
    expect(p.s.discard).toEqual(['act-shagun-01', 'act-nahi-02', 'act-nahi-01', 'act-nahi-03']);
    expect(p.s.turn.playsUsed).toBe(1);
  });
  test('nobody pays until everyone has answered', () => {
    const p = start().do({ type: 'accept', seat: 1, against: 0 });
    expect(p.s.phase).toBe('reaction');
    p.no({ type: 'pay', seat: 1, cards: ['cash-02-01'] }, 'notAwaitingYou', 'wrongPhase');
    p.do({ type: 'accept', seat: 2, against: 0 });
    expect(p.s.phase).toBe('payment');
    p.do({ type: 'pay', seat: 2, cards: ['cash-02-03'] }).do({ type: 'pay', seat: 1, cards: ['cash-02-01'] });
    expect(p.s.phase).toBe('action');
  });
  test('an unanswered window means accept by whoever was awaited', () => {
    const p = start().do({ type: 'nahi', seat: 1, card: 'act-nahi-02', against: 0 }).do({ type: 'timeout' }, 12_000);
    expect(p.s.pending!.targets.map((t) => [t.seat, t.status])).toEqual(expect.arrayContaining([[1, 'cancelled'], [2, 'paying']]));
  });
  test('a cancelled chori does nothing and still costs the play', () => {
    const p = new Play(table([{ hand: ['act-chori-01'] }, { hand: ['act-nahi-01'], sets: [['laal', ['prop-jai-01']]] }]))
      .do({ type: 'chori', seat: 0, card: 'act-chori-01', target: 1, take: 'prop-jai-01' })
      .do({ type: 'nahi', seat: 1, card: 'act-nahi-01', against: 0 }).do({ type: 'accept', seat: 0, against: 1 });
    expect(p.sets(1)).toEqual(['laal:prop-jai-01']);
    expect(p.s.turn.playsUsed).toBe(1);
  });
});

describe('payment', () => {
  const owing = (seat: Parameters<typeof table>[0][number], config = {}) => new Play(table([{ hand: ['act-vasooli-01'] }, seat], { config }))
    .do({ type: 'vasooli', seat: 0, card: 'act-vasooli-01', target: 1 }).do({ type: 'accept', seat: 1, against: 0 });
  test('overpaying is legal and gives no change', () => {
    const p = owing({ bank: ['cash-10-01', 'cash-05-01'] });
    p.no({ type: 'pay', seat: 1, cards: [] }, 'underpay').do({ type: 'pay', seat: 1, cards: ['cash-10-01', 'cash-05-01'] });
    expect(p.bank(0)).toEqual(['cash-05-01', 'cash-10-01']);
    expect(p.bank(1)).toEqual([]);
  });
  test('with allowOverpay off, no card may be spare', () => {
    const p = owing({ bank: ['cash-10-01', 'cash-01-01', 'cash-04-01'] }, { allowOverpay: false });
    p.no({ type: 'pay', seat: 1, cards: ['cash-10-01', 'cash-01-01'] }, 'overpay').do({ type: 'pay', seat: 1, cards: ['cash-10-01'] });
  });
  test('an any-group wild is kept even by a player who gives everything', () => {
    const p = owing({ bank: ['cash-01-01'], sets: [['laal', ['prop-jai-01', 'wild-any-01']]] });
    expect(p.s.phase).toBe('action');
    expect(p.sets(1)).toEqual(['laal:wild-any-01']);
    expect(p.sets(0)).toEqual(['laal:prop-jai-01']);
  });
  test('a player with only any-group wilds has nothing to pay with: no window opens', () => {
    const p = new Play(table([{ hand: ['act-vasooli-01'] }, { hand: ['act-nahi-01'], sets: [['laal', ['wild-any-01']]] }]))
      .do({ type: 'vasooli', seat: 0, card: 'act-vasooli-01', target: 1 });
    expect(p.s.phase).toBe('action');
  });
  test('an any-group wild offered as payment is refused', () => {
    owing({ bank: ['cash-10-01'], sets: [['laal', ['wild-any-01']]] })
      .no({ type: 'pay', seat: 1, cards: ['cash-10-01', 'wild-any-01'] }, 'cardHasNoValue', 'cardNotYours');
  });
  test('a hand card, a repeated card and another player\'s card cannot pay', () => {
    owing({ hand: ['cash-05-02'], bank: ['cash-03-01', 'cash-03-02'] })
      .no({ type: 'pay', seat: 1, cards: ['cash-05-02'] }, 'cardNotYours')
      .no({ type: 'pay', seat: 1, cards: ['cash-03-01', 'cash-03-01'] }, 'duplicateCard')
      .no({ type: 'pay', seat: 0, cards: ['cash-03-01', 'cash-03-02'] }, 'notAwaitingYou', 'wrongPhase');
  });
  test('a house may not leave its hotel behind; buildings land in the bank', () => {
    const p = owing({ sets: [['laal', LAAL, 'act-makan-01', 'act-hotel-01']] });
    p.no({ type: 'pay', seat: 1, cards: ['act-makan-01', 'prop-jai-01'] }, 'hotelNeedsHouse')
      .do({ type: 'pay', seat: 1, cards: ['act-makan-01', 'act-hotel-01'] });
    expect(p.bank(0)).toEqual(['act-hotel-01', 'act-makan-01']);
    expect(p.sets(1)).toEqual([`laal:${[...LAAL].sort().join('+')}`]);
  });
  test('exactly enough is no choice, so it is taken at once', () => {
    const p = owing({ bank: ['cash-03-01', 'cash-02-01'] });
    expect(p.s.phase).toBe('action');
    expect(p.events.find((e) => e.type === 'paid')).toMatchObject({ auto: true, total: 5, due: 5 });
  });
  test('the house stays on a set broken by paying, and wakes up when it is full again', () => {
    const p = new Play(table([{ hand: ['act-vasooli-01'] }, { hand: ['wild-laal-peela-01'], sets: [['laal', LAAL, 'act-makan-01']] }]))
      .do({ type: 'vasooli', seat: 0, card: 'act-vasooli-01', target: 1 }).do({ type: 'accept', seat: 1, against: 0 })
      .do({ type: 'pay', seat: 1, cards: ['prop-jai-01', 'prop-goa-01'] });
    expect(p.sets(1)).toEqual(['laal:prop-koc-01+house']);
    expect(rentFor(p.s, 1, 'laal')).toBe(2);
    p.do({ type: 'endTurn', seat: 0 }).do({ type: 'draw', seat: 1 }).do({ type: 'layProperty', seat: 1, card: 'wild-laal-peela-01', group: 'laal' });
    expect(p.sets(1)).toEqual(['laal:prop-koc-01+wild-laal-peela-01+house']);
  });
  test('suggested payment: lowest total, then bank only, then fewest cards, then ids', () => {
    const due5 = (seat: Parameters<typeof table>[0][number]) => suggestPayment(owing(seat).s, 1);
    // 5 can be made exactly by 3+2 although a 10 is in the bank.
    expect(due5({ bank: ['cash-10-01', 'cash-03-01', 'cash-02-01'] })!.sort()).toEqual(['cash-02-01', 'cash-03-01']);
    // Exact with a property beats overpaying from the bank.
    expect(due5({ bank: ['cash-04-01', 'cash-02-01'], sets: [['mitti', ['prop-kan-01']]] })!.sort()).toEqual(['cash-04-01', 'prop-kan-01']);
    // Two bank cards beat one bank card plus a property of the same total.
    expect(due5({ bank: ['cash-03-01', 'cash-01-01', 'cash-01-02'], sets: [['gulabi', ['prop-var-01']]] })!.sort()).toEqual(['cash-01-01', 'cash-01-02', 'cash-03-01']);
    // Fewest cards, then lowest id.
    expect(due5({ bank: ['cash-05-02', 'cash-05-01', 'cash-03-01', 'cash-02-01'] })).toEqual(['cash-05-01']);
  });
  test('running out of time pays the suggestion', () => {
    const p = owing({ bank: ['cash-10-01', 'cash-04-01', 'cash-02-01'] }).do({ type: 'timeout' }, 45_000);
    expect(p.bank(0)).toEqual(['cash-02-01', 'cash-04-01']);
  });
});

describe('sets', () => {
  test('a fourth card starts a new set, and paying from the full one pulls it back in', () => {
    const p = new Play(table([{ hand: ['act-vasooli-01'] }, { bank: [], sets: [['laal', LAAL], ['laal', ['wild-laal-peela-01']]] }]))
      .do({ type: 'vasooli', seat: 0, card: 'act-vasooli-01', target: 1 }).do({ type: 'accept', seat: 1, against: 0 })
      .do({ type: 'pay', seat: 1, cards: ['prop-jai-01', 'prop-goa-01'] });
    expect(p.sets(1)).toEqual(['laal:prop-koc-01+wild-laal-peela-01']);
  });
  test('broken set with a house attracts the loose card, not the other way round', () => {
    const p = new Play(table([{ sets: [['laal', ['prop-jai-01', 'prop-goa-01', 'wild-any-01'], 'act-makan-01'], ['laal', ['prop-koc-01', 'wild-laal-peela-01']]] }, {}]))
      .do({ type: 'moveWild', seat: 0, card: 'wild-any-01', group: 'hara' });
    // The natural moves before the wild.
    expect(p.sets(0)).toEqual(['hara:wild-any-01', 'laal:prop-goa-01+prop-jai-01+prop-koc-01+house', 'laal:wild-laal-peela-01']);
  });
  test('wilds: only printed groups, never the group it has, only on your own turn', () => {
    new Play(table([{ sets: [['laal', ['wild-laal-peela-01']]] }, { sets: [['peela', ['wild-laal-peela-02']]] }]))
      .no({ type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'hara' }, 'illegalGroup')
      .no({ type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'laal' }, 'noChange')
      .no({ type: 'moveWild', seat: 1, card: 'wild-laal-peela-02', group: 'laal' }, 'notYourTurn')
      .do({ type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'peela' });
  });
  test('no free moves before drawing or after the turn is given up', () => {
    new Play(table([{ sets: [['laal', ['wild-laal-peela-01']]] }, {}], { phase: 'awaitDraw' }))
      .no({ type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'peela' }, 'wrongPhase');
  });
  test('building: full sets only, never rail or seva, hotel after house', () => {
    const p = new Play(table([{ hand: ['act-makan-01', 'act-hotel-01', 'act-makan-02'], sets: [['laal', LAAL], ['seva', ['prop-bij-01', 'prop-jal-01']], ['mitti', ['prop-kan-01']]] }, {}]))
      .no({ type: 'build', seat: 0, card: 'act-makan-01', setId: 's2' }, 'cannotBuildHere')
      .no({ type: 'build', seat: 0, card: 'act-makan-01', setId: 's3' }, 'setIncomplete')
      .no({ type: 'build', seat: 0, card: 'act-hotel-01', setId: 's1' }, 'hotelNeedsHouse')
      .do({ type: 'build', seat: 0, card: 'act-makan-01', setId: 's1' })
      .no({ type: 'build', seat: 0, card: 'act-makan-02', setId: 's1' }, 'cannotBuildHere')
      .do({ type: 'build', seat: 0, card: 'act-hotel-01', setId: 's1' });
    expect(p.s.discard).toEqual([]);
    expect(p.s.turn.playsUsed).toBe(2);
  });
  test('house and hotel move together to another full set, for free', () => {
    const p = new Play(table([{ sets: [['laal', ['prop-jai-01'], 'act-makan-01', 'act-hotel-01'], ['gehra', GEHRA], ['seva', ['prop-bij-01', 'prop-jal-01']]] }, {}], { plays: 3 }))
      .no({ type: 'moveBuildings', seat: 0, fromSet: 's1', toSet: 's3' }, 'cannotBuildHere')
      .do({ type: 'moveBuildings', seat: 0, fromSet: 's1', toSet: 's2' });
    expect(rentFor(p.s, 0, 'gehra')).toBe(15);
  });
});

describe('taking', () => {
  test('kabza takes a full set with its buildings', () => {
    const p = new Play(table([{ hand: ['act-kabza-01'] }, { sets: [['laal', LAAL, 'act-makan-01', 'act-hotel-01'], ['mitti', ['prop-kan-01']]] }]))
      .no({ type: 'kabza', seat: 0, card: 'act-kabza-01', target: 1, setId: 's2' }, 'setIncomplete')
      .no({ type: 'kabza', seat: 0, card: 'act-kabza-01', target: 1, setId: 's9' }, 'setNotFound')
      .do({ type: 'kabza', seat: 0, card: 'act-kabza-01', target: 1, setId: 's1' }).do({ type: 'accept', seat: 1, against: 0 });
    expect(p.sets(0)).toEqual([`laal:${[...LAAL].sort().join('+')}+house+hotel`]);
    expect(p.sets(1)).toEqual(['mitti:prop-kan-01']);
  });
  test('chori and adla-badli never touch a full set, on either side', () => {
    const p = new Play(table([
      { hand: ['act-chori-01', 'act-adlabadli-01'], sets: [['gehra', GEHRA], ['hara', ['wild-any-01']]] },
      { sets: [['laal', LAAL], ['peela', ['wild-laal-peela-01']]] },
    ]))
      .no({ type: 'chori', seat: 0, card: 'act-chori-01', target: 1, take: 'prop-jai-01' }, 'setComplete')
      .no({ type: 'adlaBadli', seat: 0, card: 'act-adlabadli-01', target: 1, take: 'wild-laal-peela-01', give: 'prop-mum-01' }, 'setComplete')
      .do({ type: 'adlaBadli', seat: 0, card: 'act-adlabadli-01', target: 1, take: 'wild-laal-peela-01', give: 'wild-any-01' })
      .do({ type: 'accept', seat: 1, against: 0 });
    // Both wilds keep the group they had.
    expect(p.sets(0)).toEqual(['gehra:prop-del-01+prop-mum-01', 'peela:wild-laal-peela-01']);
    expect(p.sets(1)).toEqual(['hara:wild-any-01', `laal:${[...LAAL].sort().join('+')}`]);
  });
});

describe('drawing and the turn', () => {
  test('an empty hand draws five, but only at the start of a turn', () => {
    const p = new Play(table([{}, {}], { phase: 'awaitDraw' })).do({ type: 'draw', seat: 0 });
    expect(p.hand(0)).toHaveLength(5);
    const q = new Play(table([{ hand: ['act-chalo-01'] }, {}])).do({ type: 'chalo', seat: 0, card: 'act-chalo-01' });
    expect(q.hand(0)).toHaveLength(2);
  });
  test('the pile runs out in the middle of a draw', () => {
    const s = table([{ hand: ['cash-01-01'] }, {}], { phase: 'awaitDraw', draw: null });
    s.drawPile = [s.discard.pop()!];
    const top = s.drawPile[0]!;
    const total = s.discard.length;
    const p = new Play(s).do({ type: 'draw', seat: 0 });
    expect(p.hand(0)).toHaveLength(3);
    expect(p.hand(0)).toContain(top);
    expect(p.s.discard).toEqual([]);
    expect(p.s.drawPile).toHaveLength(total - 1);
  });
  test('exactly enough cards: no reshuffle yet', () => {
    const s = table([{ hand: ['cash-01-01'] }, {}], { phase: 'awaitDraw', draw: null });
    s.drawPile = s.discard.splice(0, 2);
    const p = new Play(s).do({ type: 'draw', seat: 0 });
    expect(p.s.drawPile).toEqual([]);
    expect(p.events.some((e) => e.type === 'reshuffled')).toBe(false);
  });
  test('a hand over seven must be cut to seven, in one go', () => {
    const hand = ['cash-01-01', 'cash-01-02', 'cash-01-03', 'cash-01-04', 'cash-01-05', 'cash-01-06', 'cash-02-01', 'cash-02-02', 'wild-any-01'];
    const p = new Play(table([{ hand }, {}])).do({ type: 'endTurn', seat: 0 });
    expect(p.s.phase).toBe('discard');
    p.no({ type: 'discard', seat: 0, cards: ['cash-01-01'] }, 'wrongDiscardCount')
      .no({ type: 'discard', seat: 0, cards: ['cash-01-01', 'cash-01-01'] }, 'duplicateCard')
      .no({ type: 'bank', seat: 0, card: 'cash-01-01' }, 'wrongPhase')
      .do({ type: 'discard', seat: 0, cards: ['wild-any-01', 'cash-02-01'] });
    expect(p.s.turn.seat).toBe(1);
  });
  test('three plays and no more; properties and wilds never go to the bank', () => {
    new Play(table([{ hand: ['cash-01-01', 'cash-01-02', 'cash-01-03', 'cash-01-04', 'prop-kan-01', 'wild-any-01'] }, {}]))
      .no({ type: 'bank', seat: 0, card: 'prop-kan-01' }, 'notBankable').no({ type: 'bank', seat: 0, card: 'wild-any-01' }, 'notBankable')
      .do({ type: 'bank', seat: 0, card: 'cash-01-01' }).do({ type: 'bank', seat: 0, card: 'cash-01-02' }).do({ type: 'bank', seat: 0, card: 'cash-01-03' })
      .no({ type: 'bank', seat: 0, card: 'cash-01-04' }, 'noPlaysLeft').do({ type: 'endTurn', seat: 0 });
  });
});

describe('clocks', () => {
  test('turn timeout draws, plays nothing, discards low values and keeps the any-group wild', () => {
    const hand = ['wild-any-01', 'prop-kan-01', 'cash-02-01', 'cash-02-02', 'cash-03-01', 'cash-03-02', 'cash-04-01'];
    const p = new Play(table([{ hand }, {}], { phase: 'awaitDraw', draw: ['cash-10-01', 'act-chalo-01'] })).do({ type: 'timeout' }, 45_000);
    // Lowest value first, then id: act-chalo-01 (1), prop-kan-01 (1). The wild is worth 0 but goes last.
    expect(p.hand(0)).toEqual(['cash-02-01', 'cash-02-02', 'cash-03-01', 'cash-03-02', 'cash-04-01', 'cash-10-01', 'wild-any-01']);
    expect(p.s.players[0]!.timeouts).toBe(1);
    expect(p.s.turn.seat).toBe(1);
  });
  test('the turn clock stops for a pending card and resumes with what was left', () => {
    const p = new Play(table([{ hand: ['act-vasooli-01'] }, { bank: ['cash-10-01', 'cash-01-01'] }]));
    const left = p.s.turn.deadline! - (p.now + 100);
    p.do({ type: 'vasooli', seat: 0, card: 'act-vasooli-01', target: 1 });
    expect(p.s.turn.deadline).toBeNull();
    p.do({ type: 'accept', seat: 1, against: 0 }, 9000).do({ type: 'pay', seat: 1, cards: ['cash-10-01'] }, 30_000);
    expect(p.s.turn.deadline).toBe(p.now + left);
  });
  test('one extension, twenty seconds', () => {
    const p = new Play(table([{}, {}]));
    const before = p.s.turn.deadline!;
    p.do({ type: 'extend', seat: 0 }).no({ type: 'extend', seat: 0 }, 'noExtensionsLeft');
    expect(p.s.turn.deadline).toBe(before + 20_000);
    expect(nextDeadline(p.s)).toBe(before + 20_000);
  });
  test('nothing expires early', () => {
    const p = new Play(table([{}, {}]));
    p.now = T0 + 44_999;
    p.no({ type: 'timeout' }, 'nothingExpired').do({ type: 'timeout' }, 1);
  });
  test('an absent player is played for after thirty seconds, then at once', () => {
    const p = new Play(table([{}, {}, {}])).do({ type: 'connection', seat: 1, connected: false }).do({ type: 'endTurn', seat: 0 }, 10_000);
    const gone = p.s.players[1]!.disconnectedAt!;
    expect(nextDeadline(p.s)).toBe(gone + 30_000);
    p.do({ type: 'timeout' }, 20_000);
    expect(p.s.turn.seat).toBe(2);
    p.do({ type: 'draw', seat: 2 }).do({ type: 'endTurn', seat: 2 }).do({ type: 'draw', seat: 0 }).do({ type: 'endTurn', seat: 0 });
    expect(p.s.turn.seat).toBe(1);
    p.do({ type: 'timeout' }, 0);
    expect(p.s.turn.seat).toBe(2);
  });
  test('everyone away: one timeout ends each turn at most once and returns', () => {
    const p = new Play(table([{}, {}, {}]));
    for (const seat of [0, 1, 2]) p.do({ type: 'connection', seat, connected: false });
    p.do({ type: 'timeout' }, 100_000);
    expect(p.s.players.map((x) => x.timeouts)).toEqual([1, 1, 1]);
  });
});

describe('winning', () => {
  const two: NonNullable<Parameters<typeof table>[0][number]['sets']> = [['mitti', MITTI], ['gehra', GEHRA]];
  test('three groups win at once; two sets of one group do not count twice', () => {
    const p = new Play(table([{ hand: ['wild-laal-peela-02', 'prop-sur-01'], sets: [['laal', LAAL], ['laal', ['wild-any-01', 'wild-any-02']], ['mitti', MITTI], ['santri', SANTRI.slice(0, 2)]] }, {}]))
      .do({ type: 'layProperty', seat: 0, card: 'wild-laal-peela-02', group: 'laal' });
    expect(p.s.phase).toBe('action');
    p.do({ type: 'layProperty', seat: 0, card: 'prop-sur-01', group: 'santri' });
    expect(p.s).toMatchObject({ phase: 'over', winner: 0, pending: null });
    p.no({ type: 'endTurn', seat: 0 }, 'gameOver').no({ type: 'timeout' }, 'gameOver');
    expect(nextDeadline(p.s)).toBeNull();
    expect(legalActions(p.s, 0)).toEqual([]);
  });
  test('a payment wins it between two payments, and the second debtor keeps their money', () => {
    const p = new Play(table([
      { hand: ['act-shagun-01'], sets: [...two, ['santri', SANTRI.slice(0, 2)]] },
      { bank: ['cash-05-01'], sets: [['santri', ['prop-sur-01']]] },
      { bank: ['cash-03-01', 'cash-04-01'] },
    ])).do({ type: 'shagun', seat: 0, card: 'act-shagun-01' }).do({ type: 'accept', seat: 1, against: 0 }).do({ type: 'accept', seat: 2, against: 0 })
      .do({ type: 'pay', seat: 1, cards: ['prop-sur-01'] });
    expect(p.s).toMatchObject({ phase: 'over', winner: 0, pending: null });
    expect(p.bank(2)).toEqual(['cash-03-01', 'cash-04-01']);
  });
  test('a swap that completes both: the active player wins, even from the higher seat', () => {
    const swap = (config = {}) => new Play(table([
      { sets: [['mitti', MITTI], ['gehra', GEHRA], ['santri', ['prop-luc-01', 'prop-cha-01']], ['laal', ['prop-koc-01']]] },
      { hand: ['act-adlabadli-01'], sets: [['seva', ['prop-bij-01', 'prop-jal-01']], ['peela', ['prop-kol-01', 'prop-pun-01', 'prop-ahm-01']], ['laal', ['prop-jai-01', 'prop-goa-01']], ['santri', ['prop-sur-01']]] },
    ], { seat: 1, config })).do({ type: 'adlaBadli', seat: 1, card: 'act-adlabadli-01', target: 0, take: 'prop-koc-01', give: 'prop-sur-01' }).do({ type: 'accept', seat: 0, against: 1 });
    expect(swap().s).toMatchObject({ phase: 'over', winner: 1 });
  });
  test('a swap can win it for the player who was swapped with', () => {
    const board = (config = {}) => new Play(table([
      { hand: ['act-adlabadli-01'], sets: [['santri', ['prop-sur-01']]] },
      { sets: [...two, ['santri', SANTRI.slice(0, 2)], ['laal', ['prop-koc-01']]] },
    ], { config })).do({ type: 'adlaBadli', seat: 0, card: 'act-adlabadli-01', target: 1, take: 'prop-koc-01', give: 'prop-sur-01' }).do({ type: 'accept', seat: 1, against: 0 });
    expect(board().s).toMatchObject({ phase: 'over', winner: 1 });
    // ownTurnOnly: not until their own turn starts.
    const p = board({ winCheck: 'ownTurnOnly' });
    expect(p.s.phase).toBe('action');
    p.do({ type: 'endTurn', seat: 0 });
    expect(p.s).toMatchObject({ phase: 'over', winner: 1 });
  });
  test('moving a wild can win without a play left', () => {
    const p = new Play(table([{ sets: [...two, ['laal', ['prop-jai-01', 'prop-goa-01']], ['peela', ['wild-laal-peela-01']]] }, {}], { plays: 3 }))
      .do({ type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'laal' });
    expect(p.s.winner).toBe(0);
  });
});

describe('a stuck game (R15)', () => {
  /**
   * All 106 cards on the table of five seats, nobody with a full set. Property cards and their value:
   * seats 0 and 1 hold 10 worth 24, seat 2 holds 7 worth 17, seat 3 holds 1 worth 2, seat 4 holds the
   * 11 wilds, worth 25. The other 67 cards are worth 160 and are banked as each test says.
   */
  const spread = (): SetSpec[][] => {
    const seats: SetSpec[][] = [[], [], [], [], []];
    for (const g of GROUPS) DECK.filter((c) => c.kind === 'property' && c.group === g).forEach((c, i) => seats[i]!.push([g, [c.id]]));
    seats[4] = [
      ['aasman', ['wild-mitti-aasman-01', 'wild-any-02']], ['rail', ['wild-aasman-rail-01']], ['gulabi', ['wild-gulabi-santri-01']],
      ['santri', ['wild-gulabi-santri-02']], ['laal', ['wild-laal-peela-01']], ['peela', ['wild-laal-peela-02']],
      ['gehra', ['wild-gehra-hara-01']], ['hara', ['wild-hara-rail-01']], ['seva', ['wild-rail-seva-01']], ['mitti', ['wild-any-01']],
    ];
    return seats;
  };
  const MONEY = DECK.filter((c) => c.kind !== 'property' && c.kind !== 'wild');
  /** Banks worth exactly `want[seat]`; what is left goes to seat `rest`. */
  const start = (want: Partial<Record<number, number>>, rest: number, o: { sets?: SetSpec[][]; hands?: Record<number, string[]>; setup?: Setup } = {}): Play => {
    const pool = MONEY.filter((c) => !Object.values(o.hands ?? {}).flat().includes(c.id)).sort((a, b) => b.value - a.value);
    const banks: string[][] = [[], [], [], [], []];
    for (const [seat, target] of Object.entries(want)) {
      let left = target!;
      for (const c of [...pool]) if (c.value <= left) { left -= c.value; banks[Number(seat)]!.push(c.id); pool.splice(pool.indexOf(c), 1); }
      expect(left).toBe(0);
    }
    banks[rest]!.push(...pool.map((c) => c.id));
    const s = table((o.sets ?? spread()).map((sets, i) => ({ sets, bank: banks[i]!, hand: o.hands?.[i] ?? [] })), { phase: 'awaitDraw', ...o.setup });
    expect([s.drawPile, s.discard]).toEqual([[], []]);
    return new Play(s);
  };
  const pass = (p: Play, turns: number): Play => {
    for (let i = 0; i < turns; i++) { const seat = p.s.turn.seat; p.do({ type: 'draw', seat }).do({ type: 'endTurn', seat }); }
    return p;
  };

  test('decided after exactly one round; value on the table beats the number of cards', () => {
    const p = pass(start({}, 3), 4); // seat 3: 162 on the table, one property card
    expect(p.s).toMatchObject({ phase: 'awaitDraw', turn: { dryTurns: 4 } });
    pass(p, 1);
    expect(p.s).toMatchObject({ phase: 'over', winner: 3, pending: null });
    expect(p.events.at(-1)).toMatchObject({ type: 'won', seat: 3, groups: [], by: 'tiebreak' });
    expect(nextDeadline(p.s)).toBeNull();
  });
  test('QA-1: the turn that decides it is counted in dryTurns, as its turnEnded event says', () => {
    // state.ts: "Turns in a row that ended with both piles empty and no card played".
    const p = pass(start({}, 3), 5);
    expect(p.events.map((e) => e.type)).toEqual(['turnEnded', 'won']);
    expect(p.s.turn.dryTurns).toBe(5);
  });
  test('full sets come before value', () => {
    const sets = spread();
    sets[1] = sets[1]!.filter(([g]) => g !== 'mitti');
    sets[0] = sets[0]!.map(([g, c]): SetSpec => (g === 'mitti' ? [g, [...c, 'prop-pat-01']] : [g, c]));
    const p = pass(start({}, 3, { sets }), 5);
    expect(p.events.at(-1)).toMatchObject({ type: 'won', seat: 0, groups: ['mitti'], by: 'tiebreak' });
  });
  test('equal value: more property cards, even from a higher seat', () => {
    // Seat 0: 80 + 24 with 10 cards. Seat 4: 79 + 25 with 11.
    expect(pass(start({ 0: 80, 4: 79 }, 3), 5).s.winner).toBe(4);
  });
  test('equal in everything: the lowest seat, whoever began the round', () => {
    expect(pass(start({ 0: 80, 1: 80 }, 3, { setup: { seat: 1 } }), 5).s.winner).toBe(0);
  });
  test('a last wild move wins outright, before the tiebreaker is reached', () => {
    const p = pass(start({}, 3, { setup: { config: { setsToWin: 1 } } }), 4)
      .do({ type: 'draw', seat: 4 }).do({ type: 'moveWild', seat: 4, card: 'wild-any-01', group: 'gehra' });
    expect(p.s).toMatchObject({ phase: 'over', winner: 4 });
    expect(p.events.at(-1)).toMatchObject({ type: 'won', by: 'sets' });
  });
  test('moving a wild without winning does not put the decision off', () => {
    const p = pass(start({}, 3), 4).do({ type: 'draw', seat: 4 }).do({ type: 'moveWild', seat: 4, card: 'wild-any-01', group: 'hara' }).do({ type: 'endTurn', seat: 4 });
    expect(p.s).toMatchObject({ phase: 'over', winner: 3 });
  });
  test('holding a dead card for ever does not stop it', () => {
    expect(pass(start({}, 3, { hands: { 0: ['act-nahi-01'] } }), 5).s).toMatchObject({ phase: 'over', winner: 3 });
  });
  test('playing a card starts the count again', () => {
    const p = pass(start({}, 3, { hands: { 2: ['act-nahi-01'] } }), 2)
      .do({ type: 'draw', seat: 2 }).do({ type: 'bank', seat: 2, card: 'act-nahi-01' }).do({ type: 'endTurn', seat: 2 });
    expect(p.s.turn.dryTurns).toBe(0);
    expect(pass(p, 4).s.phase).toBe('awaitDraw');
    expect(pass(p, 1).s.phase).toBe('over');
  });
  test('turns ended by the clock count too', () => {
    const p = start({}, 3);
    for (let i = 0; i < 5; i++) p.do({ type: 'timeout' }, 45_000);
    expect(p.events.at(-1)).toMatchObject({ type: 'won', seat: 3, by: 'tiebreak' });
  });
  test('with the flag off the turns go on', () => {
    expect(pass(start({}, 3, { setup: { config: { stuckGame: 'none' } } }), 23).s).toMatchObject({ phase: 'awaitDraw', winner: null, turn: { number: 24 } });
  });
  test('a chalo that only draws itself back does not put the decision off, however often it is played', () => {
    const p = start({}, 3, { hands: { 0: ['act-chalo-01'] } }).do({ type: 'draw', seat: 0 });
    for (let i = 0; i < 3; i++) p.do({ type: 'chalo', seat: 0, card: 'act-chalo-01' });
    expect(p.hand(0)).toEqual(['act-chalo-01']);
    p.do({ type: 'endTurn', seat: 0 });
    expect(p.s.turn.dryTurns).toBe(1);
    pass(p, 4);
    expect(p.s).toMatchObject({ phase: 'over', winner: 3, turn: { number: 5, dryTurns: 5 } });
  });
  test('two chalos: each only draws itself back', () => {
    const p = start({}, 3, { hands: { 0: ['act-chalo-01', 'act-chalo-02'] } }).do({ type: 'draw', seat: 0 })
      .do({ type: 'chalo', seat: 0, card: 'act-chalo-01' }).do({ type: 'chalo', seat: 0, card: 'act-chalo-02' }).do({ type: 'endTurn', seat: 0 });
    expect(p.s.turn.dryTurns).toBe(1);
  });
  test('one timeout that ends that turn and an absent player\'s turn counts both', () => {
    const p = start({}, 3, { hands: { 0: ['act-chalo-01'] } }).do({ type: 'connection', seat: 1, connected: false })
      .do({ type: 'draw', seat: 0 }).do({ type: 'chalo', seat: 0, card: 'act-chalo-01' }).do({ type: 'timeout' }, 45_000);
    expect(p.s.turn).toMatchObject({ seat: 2, dryTurns: 2 });
  });
  test('banking that chalo is a real play and starts the count again', () => {
    const p = pass(start({}, 3, { hands: { 2: ['act-chalo-01'] } }), 2).do({ type: 'draw', seat: 2 })
      .do({ type: 'chalo', seat: 2, card: 'act-chalo-01' }).do({ type: 'bank', seat: 2, card: 'act-chalo-01' }).do({ type: 'endTurn', seat: 2 });
    expect(p.s.turn.dryTurns).toBe(0);
  });
});
