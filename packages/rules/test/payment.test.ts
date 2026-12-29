import { card, type RulesConfig } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { suggestPayment } from '../src/index.js';
import { Rng } from '../src/rng.js';
import { act, cash, GEHRA, LAAL, MITTI, prop, RAIL, rejects, run, setsOf, T0, table, types, type SeatSpec } from './helper.js';

const accept = (seat: number) => ({ type: 'accept', seat, against: 0 }) as const;
const pay = (cards: string[], seat = 1) => ({ type: 'pay', seat, cards }) as const;

/** Seat 1 has accepted a vasooli (5), or a shagun (2), from seat 0. */
const charged = (payer: SeatSpec, card: 'vasooli' | 'shagun' = 'vasooli', config: Partial<RulesConfig> = {}, sets: SeatSpec['sets'] = []) =>
  run(table({ config, seats: [{ hand: [act(card)], sets }, payer] }),
    card === 'vasooli' ? { type: 'vasooli', seat: 0, card: act(card), target: 1 } : { type: 'shagun', seat: 0, card: act(card) },
    [accept(1), T0 + 1000]);

describe('paying', () => {
  it('opens a payment window and then resumes the turn', () => {
    const s = charged({ bank: [cash(5), cash(4)] });
    expect(s).toMatchObject({ phase: 'payment', turn: { deadline: null }, pending: { targets: [{ status: 'paying', due: 5, deadline: T0 + 46_000 }] } });
    const t = run(s, [pay([cash(5)]), T0 + 3000]);
    expect(t).toMatchObject({ phase: 'action', pending: null, turn: { deadline: T0 + 48_000 } });
    expect(t.players[0]!.bank).toEqual([cash(5)]);
    expect(t.last).toMatchObject([{ type: 'paid', seat: 1, to: 0, due: 5, total: 5, auto: false }]);
  });

  it('R2: any overpayment is legal and gets no change', () => {
    const t = run(charged({ bank: [cash(10), cash(5), cash(1)] }), pay([cash(10), cash(5)]));
    expect(t.players[0]!.bank).toEqual([cash(10), cash(5)]);
    expect(t.players[1]!.bank).toEqual([cash(1)]);
  });

  it('allowOverpay false: every card given must be needed', () => {
    const s = charged({ bank: [cash(10), cash(4), cash(3), cash(1)] }, 'vasooli', { allowOverpay: false });
    rejects(s, pay([cash(10), cash(1)]), 'overpay');
    rejects(s, pay([cash(4), cash(3), cash(1)]), 'overpay');
    run(s, pay([cash(10)]));
    run(s, pay([cash(4), cash(3)]));
  });

  it('refuses short, repeated, foreign and hand cards', () => {
    const s = charged({ hand: [cash(5)], bank: [cash(4), cash(3), cash(3, 2)] });
    rejects(s, pay([cash(4)]), 'underpay');
    rejects(s, pay([]), 'underpay');
    rejects(s, pay([cash(4), cash(4)]), 'duplicateCard');
    rejects(s, pay([cash(5)]), 'cardNotYours');
    rejects(s, pay([cash(4), 'toString']), 'cardNotYours');
    rejects(s, pay([cash(4), cash(3)], 0), 'notAwaitingYou');
    rejects(s, accept(1), 'wrongPhase');
    rejects(s, { type: 'nahi', seat: 1, card: cash(5), against: 0 }, 'wrongPhase');
    rejects(s, { type: 'endTurn', seat: 0 }, 'wrongPhase');
  });

  it('sends money and buildings to the bank, property to the sets, wilds in their group', () => {
    const s = charged({
      bank: ['rent-any-01'],
      sets: [
        { group: 'laal', cards: [prop('jai'), prop('goa'), 'wild-laal-peela-01'], house: act('makan'), hotel: act('hotel') },
        { group: 'peela', cards: ['wild-laal-peela-02'] },
      ],
    }, 'vasooli', {}, [{ group: 'laal', cards: [prop('koc')] }]);
    const t = run(s, pay(['rent-any-01', act('makan'), act('hotel'), prop('jai'), 'wild-laal-peela-02']));
    expect(t.players[0]!.bank).toEqual(['rent-any-01', act('makan'), act('hotel')]);
    expect(setsOf(t, 0)).toEqual([`laal ${prop('koc')} ${prop('jai')}`, 'peela wild-laal-peela-02']);
    expect(setsOf(t, 1)).toEqual([`laal ${prop('goa')} wild-laal-peela-01`]);
    expect(types(t.last)).toEqual(['paid', 'setBroken']);
  });

  it('a house needs its hotel in the same payment; a hotel may go alone', () => {
    const s = charged({ bank: [cash(3)], sets: [{ group: 'laal', cards: LAAL, house: act('makan'), hotel: act('hotel') }] });
    rejects(s, pay([act('makan'), cash(3)]), 'hotelNeedsHouse');
    const t = run(s, pay([act('hotel'), cash(3)]));
    expect(setsOf(t, 1)).toEqual([`laal ${LAAL.join(' ')} +house`]);
  });

  it('R4: a house can be left on a set with no cards', () => {
    const s = charged({ sets: [{ group: 'gehra', cards: GEHRA, house: act('makan') }] });
    expect(setsOf(run(s, pay(GEHRA)), 1)).toEqual(['gehra +house']);
  });

  it('takes everything, unasked, when it is worth the debt or less', () => {
    const poor = charged({ bank: [cash(1)], sets: [{ group: 'laal', cards: [prop('goa')] }] });
    expect(poor).toMatchObject({ phase: 'action', pending: null });
    expect(poor.last).toMatchObject([{ type: 'accepted' }, { type: 'paid', due: 5, total: 4, auto: true }]);
    const exact = charged({ bank: [cash(2)], sets: [{ group: 'laal', cards: [prop('goa')] }] });
    expect(exact.last).toMatchObject([{ type: 'accepted' }, { type: 'paid', total: 5, auto: true }]);
  });

  it('R3: an any-group wild is never payment, even when giving everything', () => {
    const wild = { group: 'laal' as const, cards: ['wild-any-01', prop('goa')] };
    rejects(charged({ bank: [cash(10)], sets: [wild] }), pay(['wild-any-01', cash(10)]), 'cardHasNoValue');
    expect(setsOf(charged({ sets: [wild] }), 1)).toEqual(['laal wild-any-01']);
  });

  it('anyWildPays: it goes only when everything else falls short', () => {
    const config = { anyWildPays: true };
    const wild = { group: 'laal' as const, cards: ['wild-any-01', prop('goa')] };
    expect(setsOf(charged({ sets: [wild] }, 'vasooli', config), 1)).toEqual([]);
    expect(setsOf(charged({ bank: [cash(2)], sets: [wild] }, 'vasooli', config), 1)).toEqual(['laal wild-any-01']);
    const s = charged({ bank: [cash(10)], sets: [wild] }, 'vasooli', config);
    rejects(s, pay(['wild-any-01', cash(10)]), 'cardHasNoValue');
    // With only the wild there is still something to lose, so the player is asked first.
    const only = run(table({ config, seats: [{ hand: [act('vasooli')] }, { sets: [{ group: 'laal', cards: ['wild-any-01'] }] }] }),
      { type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 });
    expect(only.phase).toBe('reaction');
    expect(setsOf(run(only, accept(1)), 0)).toEqual(['laal wild-any-01']);
  });

  it('R13: a player with nothing to give is not asked', () => {
    const start = table({ seats: [{ hand: [act('vasooli')] }, { hand: [act('nahi')], sets: [{ group: 'laal', cards: ['wild-any-01'] }] }] });
    const s = run(start, [{ type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 }, T0 + 9]);
    expect(s).toMatchObject({ phase: 'action', pending: null, turn: { playsUsed: 1, deadline: start.turn.deadline } });
    expect(s.last.slice(1)).toMatchObject([{ type: 'charged' }, { type: 'paid', total: 0, cards: [], auto: true }]);
  });
});

describe('several payers', () => {
  const start = () => run(table({ seats: [
    { hand: [act('shagun')], sets: [{ group: 'gehra', cards: GEHRA }, { group: 'mitti', cards: MITTI }, { group: 'laal', cards: LAAL.slice(0, 2) }] },
    { bank: [cash(3), cash(4)] }, {}, { bank: [cash(1)] }, { sets: [{ group: 'laal', cards: [prop('koc'), 'wild-laal-peela-01'] }] },
  ] }), { type: 'shagun', seat: 0, card: act('shagun') });

  it('pay at the same time, and those without a choice are settled for them', () => {
    const asked = start();
    expect(asked.pending!.targets.map((t) => t.status)).toEqual(['deciding', 'settled', 'deciding', 'deciding']);
    const two = run(asked, accept(3), accept(4));
    expect(two.phase).toBe('reaction'); // nobody pays until everyone has answered
    expect(two.players[3]!.bank).toEqual([cash(1)]);
    const s = run(two, accept(1));
    expect(s.pending!.targets.map((t) => t.status)).toEqual(['paying', 'settled', 'settled', 'paying']);
    expect(s.players[0]!.bank).toEqual([cash(1)]);
    const t = run(s, pay([cash(3)]));
    expect(t.phase).toBe('payment');
    rejects(t, pay([cash(4)]), 'notAwaitingYou');
  });

  it('one payment can win the game, and the rest are dropped', () => {
    const s = run(start(), accept(1), accept(3), accept(4), pay([prop('koc')], 4));
    expect(s).toMatchObject({ phase: 'over', winner: 0, pending: null });
    expect(types(s.last)).toEqual(['paid', 'setCompleted', 'won']);
    expect(s.players[1]!.bank).toEqual([cash(3), cash(4)]);
  });

  it('a forced payment can win too, before later ones are taken', () => {
    const s = run(table({ seats: [
      { hand: [act('shagun')], sets: [{ group: 'gehra', cards: GEHRA }, { group: 'mitti', cards: MITTI }, { group: 'rail', cards: RAIL.slice(0, 3) }] },
      { sets: [{ group: 'rail', cards: [RAIL[3]!] }] }, { bank: [cash(1)] },
    ] }), { type: 'shagun', seat: 0, card: act('shagun') }, accept(1), accept(2));
    expect(s.winner).toBe(0);
    expect(s.players[2]!.bank).toEqual([cash(1)]);
  });

  it('a target can win on another player\'s turn', () => {
    const s = run(table({ seats: [
      { hand: [act('adlaBadli')], sets: [{ group: 'laal', cards: [prop('koc')] }] },
      { sets: [{ group: 'gehra', cards: GEHRA }, { group: 'mitti', cards: MITTI }, { group: 'laal', cards: LAAL.slice(0, 2) }, { group: 'rail', cards: [RAIL[0]!] }] },
    ] }), { type: 'adlaBadli', seat: 0, card: act('adlaBadli'), target: 1, give: prop('koc'), take: RAIL[0]! }, accept(1));
    expect(s).toMatchObject({ phase: 'over', winner: 1, turn: { seat: 0 } });
  });
});

describe('suggestPayment', () => {
  const suggest = (payer: SeatSpec, card: 'vasooli' | 'shagun' = 'vasooli') => suggestPayment(charged(payer, card), 1);

  it('is null for anyone not paying', () => {
    expect(suggestPayment(table({ seats: [{}, {}] }), 0)).toBeNull();
    expect(suggestPayment(charged({ bank: [cash(10)] }), 0)).toBeNull();
  });
  it('takes the lowest total that covers', () => {
    expect(suggest({ bank: [cash(10), cash(4), cash(2)] })).toEqual([cash(2), cash(4)]);
  });
  it('prefers bank only, even with more cards', () => {
    expect(suggest({ bank: [cash(1), cash(1, 2), cash(1, 3)], sets: [{ group: 'gulabi', cards: [prop('var')] }] }, 'shagun')).toEqual([cash(1), cash(1, 2)]);
  });
  it('but takes property when that is cheaper', () => {
    expect(suggest({ bank: [cash(10)], sets: [{ group: 'gulabi', cards: [prop('var')] }] }, 'shagun')).toEqual([prop('var')]);
  });
  it('then fewest cards, then ids in order', () => {
    expect(suggest({ bank: [cash(1), cash(1, 2), cash(1, 3), cash(2), cash(3), cash(5, 2)] })).toEqual([cash(5, 2)]);
    expect(suggest({ bank: [cash(4, 2), cash(4, 1), cash(1, 2), cash(1, 3)] })).toEqual([cash(1, 2), cash(4, 1)]);
  });
  it('sends a house only with its hotel', () => {
    const built = { group: 'laal' as const, cards: ['wild-any-01', 'wild-any-02', 'wild-laal-peela-01'], house: act('makan'), hotel: act('hotel') };
    expect(suggest({ sets: [built] })).toEqual([act('hotel'), act('makan')].sort());
    expect(suggest({ bank: [cash(2)], sets: [built] })).toEqual([cash(2), 'wild-laal-peela-01']);
  });

  it('agrees with trying every subset', () => {
    const rng = Rng.fromSeed('subsets');
    const pool = [cash(1), cash(1, 2), cash(2), cash(2, 2), cash(3), cash(4), cash(5), cash(10), act('chalo'), act('kabza')];
    const value = (ids: string[]) => ids.reduce((n, id) => n + card(id).value, 0);
    for (let round = 0; round < 60; round++) {
      const bank = rng.shuffle([...pool]).slice(0, rng.below(7));
      const sets = [
        { group: 'laal' as const, cards: [...LAAL], house: act('makan'), hotel: act('hotel') },
        { group: 'gehra' as const, cards: ['wild-gehra-hara-01', 'wild-any-01'], ...(round % 2 ? { house: act('makan', 2), hotel: act('hotel', 2) } : {}) },
      ];
      const base = charged({ bank, sets });
      const due = 1 + rng.below(value(bank) + 19);
      const s = { ...base, pending: { ...base.pending!, targets: [{ ...base.pending!.targets[0]!, due }] } };
      const items = [...bank, ...LAAL, act('makan'), act('hotel'), 'wild-gehra-hara-01', ...(round % 2 ? [act('makan', 2), act('hotel', 2)] : [])].sort();
      let best: { key: number[]; ids: string[] } | null = null;
      for (let mask = 1; mask < 1 << items.length; mask++) {
        const ids = items.filter((_, i) => mask & (1 << i));
        if ([1, 2].some((n) => ids.includes(act('makan', n)) && !ids.includes(act('hotel', n)))) continue;
        const total = value(ids);
        if (total < due) continue;
        const key = [total, Number(ids.some((id) => !bank.includes(id))), ids.length];
        const diff = best ? key.map((k, i) => k - best!.key[i]!).find((d) => d !== 0) ?? (ids.join() < best.ids.join() ? -1 : 1) : -1;
        if (diff < 0) best = { key, ids };
      }
      expect(suggestPayment(s, 1)).toEqual(best!.ids);
    }
  });

  it('is quick with over forty cards', () => {
    const bank = ['01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '02-01', '02-02', '02-03', '02-04', '02-05', '03-01', '03-02', '03-03',
      '04-01', '04-02', '04-03', '05-01', '05-02', '10-01'].map((x) => `cash-${x}`)
      .concat(Array.from({ length: 10 }, (_, i) => `act-chalo-${String(i + 1).padStart(2, '0')}`));
    const sets = [{ group: 'laal' as const, cards: LAAL }, { group: 'gehra' as const, cards: GEHRA }];
    const s = charged({ bank: bank.concat('act-nahi-01', 'act-nahi-02', 'act-kabza-01', 'act-kabza-02', 'rent-any-01', 'rent-any-02', 'act-shagun-01'), sets });
    const from = process.hrtime.bigint();
    for (let i = 0; i < 100; i++) suggestPayment(s, 1);
    expect(Number(process.hrtime.bigint() - from) / 1e6 / 100).toBeLessThan(5);
  });
});
