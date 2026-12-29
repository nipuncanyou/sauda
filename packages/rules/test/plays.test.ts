import { describe, expect, it } from 'vitest';
import { rentFor } from '../src/index.js';
import { begin } from '../src/tx.js';
import { checkWin } from '../src/win.js';
import { AASMAN, act, cash, GEHRA, GULABI, LAAL, MITTI, prop, RAIL, rejects, run, setsOf, T0, table, types } from './helper.js';

const accept = (seat: number, against = 0) => ({ type: 'accept', seat, against }) as const;

describe('bank', () => {
  it('takes money, action and rent cards', () => {
    const hand = [cash(5), act('nahi'), 'rent-any-01'];
    const s = run(table({ seats: [{ hand }, {}] }), ...hand.map((card) => ({ type: 'bank', seat: 0, card }) as const));
    expect(s.players[0]).toMatchObject({ hand: [], bank: hand });
    expect(s.last).toMatchObject([{ type: 'banked', card: 'rent-any-01' }]);
  });
  it('refuses property, wilds and cards not held', () => {
    const s = table({ seats: [{ hand: [prop('goa'), 'wild-any-01'], bank: [cash(1)] }, {}] });
    rejects(s, { type: 'bank', seat: 0, card: prop('goa') }, 'notBankable');
    rejects(s, { type: 'bank', seat: 0, card: 'wild-any-01' }, 'notBankable');
    rejects(s, { type: 'bank', seat: 0, card: cash(1) }, 'cardNotInHand');
    rejects(s, { type: 'bank', seat: 0, card: 'constructor' }, 'cardNotInHand');
  });
});

describe('laying property', () => {
  it('starts a set, joins it, completes it, and starts another', () => {
    const s = run(table({ seats: [{ hand: [...LAAL, 'wild-laal-peela-01'] }, {}] }),
      ...LAAL.map((card) => ({ type: 'layProperty', seat: 0, card, group: 'laal' }) as const));
    expect(setsOf(s, 0)).toEqual([`laal ${LAAL.join(' ')}`]);
    expect(types(s.last)).toEqual(['laidProperty', 'setCompleted']);
    const t = run({ ...s, turn: { ...s.turn, playsUsed: 0 } }, { type: 'layProperty', seat: 0, card: 'wild-laal-peela-01', group: 'laal' });
    expect(setsOf(t, 0)).toEqual([`laal ${LAAL.join(' ')}`, 'laal wild-laal-peela-01']);
    expect(types(t.last)).toEqual(['laidProperty']);
  });
  it('refuses the wrong group or kind of card', () => {
    const s = table({ seats: [{ hand: [prop('goa'), 'wild-laal-peela-01', cash(1)] }, {}] });
    rejects(s, { type: 'layProperty', seat: 0, card: prop('goa'), group: 'peela' }, 'illegalGroup');
    rejects(s, { type: 'layProperty', seat: 0, card: 'wild-laal-peela-01', group: 'hara' }, 'illegalGroup');
    rejects(s, { type: 'layProperty', seat: 0, card: cash(1), group: 'laal' }, 'wrongCard');
    rejects(s, { type: 'layProperty', seat: 0, card: prop('koc'), group: 'laal' }, 'cardNotInHand');
  });
  it('R14: any-group wilds alone make a full, rent-earning set', () => {
    const s = run(table({ seats: [{ hand: ['wild-any-01', 'wild-any-02'] }, {}] }),
      { type: 'layProperty', seat: 0, card: 'wild-any-01', group: 'gehra' }, { type: 'layProperty', seat: 0, card: 'wild-any-02', group: 'gehra' });
    expect(types(s.last)).toContain('setCompleted');
    expect(rentFor(s, 0, 'gehra')).toBe(8);
  });
});

describe('moving wilds', () => {
  it('is free, may break a full set, and leaves the house behind (R4)', () => {
    const s = run(table({ playsUsed: 3, seats: [{ sets: [
      { group: 'laal', cards: [prop('jai'), prop('goa'), 'wild-laal-peela-01'], house: act('makan'), hotel: act('hotel') },
      { group: 'peela', cards: [prop('kol')] },
    ] }, {}] }), { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'peela' });
    expect(setsOf(s, 0)).toEqual([`laal ${prop('jai')} ${prop('goa')} +house +hotel`, `peela ${prop('kol')} wild-laal-peela-01`]);
    expect(s.last).toMatchObject([{ type: 'movedWild', from: 'laal', to: 'peela' }, { type: 'setBroken', group: 'laal' }]);
    expect(rentFor(s, 0, 'laal')).toBe(3);
    expect(s.turn.playsUsed).toBe(3);
  });
  it('removes a set left with nothing', () => {
    const s = run(table({ seats: [{ sets: [{ group: 'laal', cards: ['wild-laal-peela-01'] }] }, {}] }),
      { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'peela' });
    expect(setsOf(s, 0)).toEqual(['peela wild-laal-peela-01']);
  });
  it('merges what is left of a broken set, naturals before wilds (R11)', () => {
    // The second laal set has the wild first, but its natural moves; the wild then follows.
    const s = run(table({ seats: [{ sets: [
      { group: 'laal', cards: ['wild-laal-peela-01', 'wild-any-01', prop('jai')] },
      { group: 'laal', cards: ['wild-laal-peela-02', prop('goa')] },
    ] }, {}] }), { type: 'moveWild', seat: 0, card: 'wild-any-01', group: 'rail' });
    expect(setsOf(s, 0)).toEqual([`laal wild-laal-peela-01 ${prop('jai')} ${prop('goa')}`, 'laal wild-laal-peela-02', 'rail wild-any-01']);
  });
  it('gathers part sets into the one with a building, even an emptier one', () => {
    const s = run(table({ seats: [{ sets: [
      { group: 'laal', cards: [prop('jai'), prop('goa')] },
      { group: 'peela', cards: ['wild-laal-peela-01', prop('kol'), prop('pun')], house: act('makan') },
      { group: 'peela', cards: [prop('ahm'), 'wild-laal-peela-02'] },
    ] }, {}] }), { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'laal' });
    expect(setsOf(s, 0)).toEqual([
      `laal ${prop('jai')} ${prop('goa')} wild-laal-peela-01`,
      `peela ${prop('kol')} ${prop('pun')} ${prop('ahm')} +house`, 'peela wild-laal-peela-02',
    ]);
    expect(types(s.last)).toEqual(['movedWild', 'setCompleted']); // one peela broken, one completed: no net change
  });
  it('refuses what is not possible', () => {
    const s = table({ seats: [{ hand: ['wild-any-01'], sets: [{ group: 'laal', cards: [prop('goa'), 'wild-laal-peela-01'] }] }, {}] });
    rejects(s, { type: 'moveWild', seat: 0, card: 'wild-any-01', group: 'laal' }, 'cardNotYours');
    rejects(s, { type: 'moveWild', seat: 0, card: prop('goa'), group: 'peela' }, 'wrongCard');
    rejects(s, { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'hara' }, 'illegalGroup');
    rejects(s, { type: 'moveWild', seat: 0, card: 'wild-laal-peela-01', group: 'laal' }, 'noChange');
  });
});

describe('houses and hotels', () => {
  const sets = [
    { group: 'laal' as const, cards: LAAL }, { group: 'rail' as const, cards: RAIL },
    { group: 'peela' as const, cards: [prop('kol')] },
  ];
  it('go on a full set, one play each, and raise its rent', () => {
    const s = run(table({ seats: [{ hand: [act('makan'), act('hotel')], sets }, {}] }),
      { type: 'build', seat: 0, card: act('makan'), setId: 's1' });
    expect(rentFor(s, 0, 'laal')).toBe(9);
    expect(s.last).toMatchObject([{ type: 'built', building: 'house', setId: 's1' }]);
    const t = run(s, { type: 'build', seat: 0, card: act('hotel'), setId: 's1' });
    expect(rentFor(t, 0, 'laal')).toBe(13);
    expect(t.turn.playsUsed).toBe(2);
    expect(t.discard).toEqual([]);
  });
  it('refuse the wrong place', () => {
    const hand = [act('makan'), act('hotel'), cash(1)];
    const s = table({ seats: [{ hand, sets }, {}] });
    const build = (card: string, setId: string) => ({ type: 'build', seat: 0, card, setId }) as const;
    rejects(s, build(act('hotel'), 's1'), 'hotelNeedsHouse');
    rejects(s, build(act('makan'), 's2'), 'cannotBuildHere');
    rejects(s, build(act('makan'), 's3'), 'setIncomplete');
    rejects(s, build(act('makan'), 's9'), 'setNotFound');
    rejects(s, build(cash(1), 's1'), 'wrongCard');
    const built = table({ seats: [{ hand, sets: [{ ...sets[0]!, house: act('makan', 2), hotel: act('hotel', 2) }] }, {}] });
    rejects(built, build(act('makan'), 's1'), 'cannotBuildHere');
    rejects(built, build(act('hotel'), 's1'), 'cannotBuildHere');
  });
  it('move together to another full set, even from a broken one (R4)', () => {
    const s = run(table({ playsUsed: 3, seats: [{ sets: [
      { group: 'peela', cards: [], house: act('makan'), hotel: act('hotel') }, { group: 'laal', cards: LAAL },
    ] }, {}] }), { type: 'moveBuildings', seat: 0, fromSet: 's1', toSet: 's2' });
    expect(setsOf(s, 0)).toEqual([`laal ${LAAL.join(' ')} +house +hotel`]);
    expect(types(s.last)).toEqual(['movedBuildings']);
  });
  it('do not move where they may not stand', () => {
    const s = table({ seats: [{ sets: [
      { group: 'laal', cards: LAAL, house: act('makan') }, { group: 'rail', cards: RAIL },
      { group: 'peela', cards: [prop('kol')] }, { group: 'gulabi', cards: ['wild-gulabi-santri-01'], house: act('makan', 2) },
    ] }, { sets: [{ group: 'gehra', cards: GEHRA, house: act('makan', 3) }] }] });
    const move = (fromSet: string, toSet: string) => ({ type: 'moveBuildings', seat: 0, fromSet, toSet }) as const;
    rejects(s, move('s1', 's2'), 'cannotBuildHere');
    rejects(s, move('s1', 's3'), 'setIncomplete');
    rejects(s, move('s4', 's1'), 'cannotBuildHere');
    rejects(s, move('s1', 's1'), 'noChange');
    rejects(s, move('s2', 's1'), 'noChange');
    rejects(s, move('s1', 's5'), 'setNotFound');
    rejects(s, move('s5', 's1'), 'setNotFound');
  });
  it('a broken set earns building rent again once refilled', () => {
    const s = run(table({ seats: [{ hand: [prop('koc')], sets: [{ group: 'laal', cards: LAAL.slice(0, 2), house: act('makan') }] }, {}] }),
      { type: 'layProperty', seat: 0, card: prop('koc'), group: 'laal' });
    expect(rentFor(s, 0, 'laal')).toBe(9);
  });
  it('an empty set with a house takes the next card of its group', () => {
    const s = run(table({ seats: [{ hand: [prop('koc')], sets: [{ group: 'laal', cards: [], house: act('makan') }] }, {}] }),
      { type: 'layProperty', seat: 0, card: prop('koc'), group: 'laal' });
    expect(setsOf(s, 0)).toEqual([`laal ${prop('koc')} +house`]);
  });
});

describe('chalo', () => {
  it('draws two and may be repeated', () => {
    const s = run(table({ seats: [{ hand: [act('chalo'), act('chalo', 2)] }, {}] }),
      { type: 'chalo', seat: 0, card: act('chalo') }, { type: 'chalo', seat: 0, card: act('chalo', 2) });
    expect(s.players[0]!.hand).toHaveLength(4);
    expect(s.turn.playsUsed).toBe(2);
    expect(types(s.last)).toEqual(['playedAction', 'drew']);
  });
  it('can be reshuffled and drawn again', () => {
    const start = table({ seats: [{ hand: [act('chalo')] }, {}], restTo: 'discard' });
    const s = run(start, { type: 'chalo', seat: 0, card: act('chalo') });
    expect(s.last[1]).toMatchObject({ type: 'reshuffled', count: start.discard.length + 1 });
    expect([...s.drawPile, ...s.players[0]!.hand]).toContain(act('chalo'));
  });
});

describe('kabza', () => {
  const seats = [{ hand: [act('kabza')], sets: [{ group: 'laal' as const, cards: ['wild-laal-peela-01'] }] },
    { sets: [{ group: 'laal' as const, cards: LAAL, house: act('makan'), hotel: act('hotel') }, { group: 'peela' as const, cards: [prop('kol')] }] }];
  const kabza = (setId: string, target = 1) => ({ type: 'kabza', seat: 0, card: act('kabza'), target, setId }) as const;
  it('takes the set with its buildings and leaves a part set alone', () => {
    const open = run(table({ seats }), kabza('s2'));
    expect(open).toMatchObject({ phase: 'reaction', discard: [act('kabza')], pending: { source: 0, turnMsLeft: 45_000, targets: [{ seat: 1, status: 'deciding', due: 0 }] } });
    const s = run(open, accept(1));
    expect(setsOf(s, 0)).toEqual(['laal wild-laal-peela-01', `laal ${LAAL.join(' ')} +house +hotel`]);
    expect(setsOf(s, 1)).toEqual([`peela ${prop('kol')}`]);
    expect(types(s.last)).toEqual(['accepted', 'tookSet', 'setBroken', 'setCompleted']);
    expect(s).toMatchObject({ phase: 'action', pending: null });
  });
  it('needs a full set of an opponent', () => {
    const s = table({ seats });
    rejects(s, kabza('s3'), 'setIncomplete');
    rejects(s, kabza('s1'), 'setNotFound');
    rejects(s, kabza('s1', 0), 'illegalTarget');
    rejects(s, kabza('s2', 4), 'illegalTarget');
  });
});

describe('chori and adla-badli', () => {
  const seats = [
    { hand: [act('chori'), act('adlaBadli'), cash(1)], sets: [{ group: 'peela' as const, cards: [prop('kol')] }, { group: 'gehra' as const, cards: GEHRA }] },
    { bank: [cash(2)], sets: [{ group: 'laal' as const, cards: [prop('goa'), 'wild-laal-peela-01'] }, { group: 'mitti' as const, cards: MITTI }] },
  ];
  const chori = (take: string, target = 1, card = act('chori')) => ({ type: 'chori', seat: 0, card, target, take }) as const;
  const swap = (give: string, take: string, target = 1) => ({ type: 'adlaBadli', seat: 0, card: act('adlaBadli'), target, take, give }) as const;

  it('chori takes one card, a wild keeping its group', () => {
    const s = run(table({ seats }), chori('wild-laal-peela-01'), accept(1));
    expect(setsOf(s, 0)).toContain('laal wild-laal-peela-01');
    expect(setsOf(s, 1)[0]).toBe(`laal ${prop('goa')}`);
    expect(types(s.last)).toEqual(['accepted', 'stole']);
  });
  it('chori refuses full sets, cards not there, and itself', () => {
    const s = table({ seats });
    rejects(s, chori(prop('kan')), 'setComplete');
    rejects(s, chori(cash(2)), 'illegalTarget');
    rejects(s, chori(prop('kol'), 0), 'illegalTarget');
    rejects(s, chori(prop('goa'), 1, cash(1)), 'wrongCard');
  });
  it('adla-badli swaps one for one', () => {
    const s = run(table({ seats }), swap(prop('kol'), 'wild-laal-peela-01'), accept(1));
    expect(setsOf(s, 0)).toEqual([`gehra ${GEHRA.join(' ')}`, 'laal wild-laal-peela-01']);
    expect(setsOf(s, 1)).toEqual([`laal ${prop('goa')}`, `mitti ${MITTI.join(' ')}`, `peela ${prop('kol')}`]);
    expect(types(s.last)).toEqual(['accepted', 'swapped']);
  });
  it('adla-badli works within one group', () => {
    const s = run(table({ seats: [{ hand: [act('adlaBadli')], sets: [{ group: 'laal', cards: [prop('jai')] }] }, seats[1]!] }),
      swap(prop('jai'), 'wild-laal-peela-01'), accept(1));
    expect(setsOf(s, 0)).toEqual(['laal wild-laal-peela-01']);
    expect(setsOf(s, 1)[0]).toBe(`laal ${prop('goa')} ${prop('jai')}`);
  });
  it('adla-badli refuses full sets on either side and cards not owned', () => {
    const s = table({ seats });
    rejects(s, swap(prop('mum'), prop('goa')), 'setComplete');
    rejects(s, swap(prop('kol'), prop('kan')), 'setComplete');
    rejects(s, swap(prop('goa'), prop('goa')), 'cardNotYours');
    rejects(s, swap(prop('kol'), prop('mum')), 'illegalTarget');
    rejects(s, swap(prop('kol'), prop('goa'), 3), 'illegalTarget');
  });
});

describe('rent', () => {
  const sets = [{ group: 'laal' as const, cards: LAAL, house: act('makan') }, { group: 'laal' as const, cards: ['wild-laal-peela-01'] }];
  const hand = ['rent-laal-peela-01', 'rent-any-01', 'rent-hara-gehra-01', act('doGuna'), act('doGuna', 2), cash(1)];
  const rich = { bank: [cash(10)] };
  const s = table({ seats: [{ hand, sets }, rich, { bank: [cash(5), cash(5, 2)] }] });
  const rent = (card: string, target: number | null, doubles: string[] = [], group: 'laal' | 'peela' | 'gehra' = 'laal') =>
    ({ type: 'rent', seat: 0, card, group, doubles, target }) as const;

  it('uses the best set and charges everyone in full', () => {
    expect(rentFor(s, 0, 'laal')).toBe(9);
    expect(rentFor(s, 0, 'peela')).toBe(0);
    expect(rentFor(s, 4, 'laal')).toBe(0);
    const t = run(s, rent('rent-laal-peela-01', null));
    expect(t.pending!.targets).toMatchObject([{ seat: 1, due: 9 }, { seat: 2, due: 9 }]);
    expect(t.last).toMatchObject([{ type: 'playedAction', targets: [1, 2], group: 'laal' }, { type: 'charged', reason: 'rent', amount: 9 }, { type: 'charged', seat: 2 }]);
    expect(t.turn.playsUsed).toBe(1);
  });
  it('an any-group card charges one player', () => {
    expect(run(s, rent('rent-any-01', 2)).pending!.targets).toMatchObject([{ seat: 2, due: 9 }]);
  });
  it('each do guna doubles and costs a play', () => {
    const one = run(s, rent('rent-any-01', 1, [act('doGuna')]));
    expect(one).toMatchObject({ turn: { playsUsed: 2 }, pending: { effect: { amount: 18 }, cards: ['rent-any-01', act('doGuna')] } });
    const two = run(s, rent('rent-any-01', 1, [act('doGuna'), act('doGuna', 2)]));
    expect(two).toMatchObject({ turn: { playsUsed: 3 }, pending: { effect: { amount: 36 } } });
    const late = table({ playsUsed: 2, seats: [{ hand, sets }, rich, {}] });
    rejects(late, rent('rent-any-01', 1, [act('doGuna')]), 'noPlaysLeft');
  });
  it('refuses the wrong cards, groups and targets', () => {
    rejects(s, rent(cash(1), null), 'wrongCard');
    rejects(s, rent('rent-any-01', 1, [cash(1)]), 'wrongCard');
    rejects(s, rent('rent-any-01', 1, [act('doGuna'), act('doGuna')]), 'duplicateCard');
    rejects(s, rent('rent-any-01', 1, ['rent-any-02']), 'cardNotInHand');
    rejects(s, rent('rent-hara-gehra-01', null), 'illegalGroup');
    rejects(s, rent('rent-hara-gehra-01', null, [], 'gehra'), 'noPropertyInGroup');
    rejects(s, rent('rent-laal-peela-01', 1), 'illegalTarget');
    rejects(s, rent('rent-any-01', null), 'illegalTarget');
    rejects(s, rent('rent-any-01', 0), 'illegalTarget');
    rejects(s, rent('rent-any-01', 3), 'illegalTarget');
  });
  it('a house with no cards under it is not a property', () => {
    const bare = table({ seats: [{ hand, sets: [{ group: 'laal', cards: [], house: act('makan') }] }, rich] });
    rejects(bare, rent('rent-any-01', 1), 'noPropertyInGroup');
  });
  it('do guna does nothing alone', () => {
    rejects(s, { type: 'chalo', seat: 0, card: act('doGuna') }, 'wrongCard');
  });
});

describe('vasooli and shagun', () => {
  it('vasooli charges one player 5', () => {
    const s = table({ seats: [{ hand: [act('vasooli')] }, { bank: [cash(10)] }, {}] });
    const v = (target: number) => ({ type: 'vasooli', seat: 0, card: act('vasooli'), target }) as const;
    expect(run(s, v(1)).pending).toMatchObject({ effect: { type: 'charge', reason: 'vasooli', amount: 5 }, targets: [{ seat: 1, due: 5 }] });
    rejects(s, v(0), 'illegalTarget');
    rejects(s, v(3), 'illegalTarget');
  });
  it('shagun charges everyone else 2, in turn order', () => {
    const s = run(table({ turn: 1, seats: [{ bank: [cash(3)] }, { hand: [act('shagun')] }, { bank: [cash(4)] }] }), { type: 'shagun', seat: 1, card: act('shagun') });
    expect(s.pending!.targets.map((t) => [t.seat, t.due])).toEqual([[2, 2], [0, 2]]);
  });
});

describe('winning', () => {
  const two = [{ group: 'gehra' as const, cards: GEHRA }, { group: 'mitti' as const, cards: MITTI }];
  it('three full sets in three groups, at once', () => {
    const s = run(table({ seats: [{ hand: [prop('koc')], sets: [...two, { group: 'laal', cards: LAAL.slice(0, 2) }] }, {}] }),
      { type: 'layProperty', seat: 0, card: prop('koc'), group: 'laal' });
    expect(s).toMatchObject({ phase: 'over', winner: 0, turn: { deadline: null } });
    expect(s.last.at(-1)).toMatchObject({ type: 'won', seat: 0, groups: ['mitti', 'laal', 'gehra'] });
    rejects(s, { type: 'endTurn', seat: 0 }, 'gameOver');
    rejects(s, { type: 'timeout' }, 'gameOver', T0 + 1e9);
    rejects(s, { type: 'connection', seat: 0, connected: false }, 'gameOver');
  });
  it('two full sets of one group count once', () => {
    const s = run(table({ seats: [{ hand: ['wild-any-01'], sets: [...two, { group: 'gehra', cards: ['wild-gehra-hara-01'] }] }, {}] }),
      { type: 'layProperty', seat: 0, card: 'wild-any-01', group: 'gehra' });
    expect(s.winner).toBeNull();
  });
  it('a swap that completes sets for both goes to the active player', () => {
    const seats = [
      { hand: [act('adlaBadli')], sets: [...two, { group: 'laal' as const, cards: LAAL.slice(0, 2) }, { group: 'aasman' as const, cards: [AASMAN[2]!] }] },
      { sets: [{ group: 'gulabi' as const, cards: GULABI }, { group: 'rail' as const, cards: RAIL }, { group: 'aasman' as const, cards: AASMAN.slice(0, 2) }, { group: 'laal' as const, cards: [prop('koc')] }] },
    ];
    const swap = { type: 'adlaBadli', card: act('adlaBadli'), take: prop('koc'), give: AASMAN[2]! } as const;
    const s = run(table({ seats }), { ...swap, seat: 0, target: 1 }, accept(1));
    expect(s).toMatchObject({ winner: 0, pending: null });
    // The same from seat 1, so it is not just the lowest seat.
    const [me, other] = seats;
    const t = run(table({ seats: [other!, me!], turn: 1 }), { ...swap, seat: 1, target: 0 }, accept(0, 1));
    expect(t.winner).toBe(1);
  });
  it('with neither active, the lowest seat wins', () => {
    // No single card completes sets for two bystanders, so the check is called directly.
    const s = table({ config: { setsToWin: 2, winCheck: 'ownTurnOnly' }, seats: [
      {}, { sets: [{ group: 'laal', cards: LAAL }, { group: 'rail', cards: RAIL }] }, { sets: two },
    ] });
    const tx = begin({ ...s, config: { ...s.config, winCheck: 'immediate' } }, T0);
    checkWin(tx);
    expect(tx.s.winner).toBe(1);
  });
  it('ownTurnOnly: sets gained on another turn count when your turn starts', () => {
    const seats = [{ hand: [act('chori')] }, { sets: two }];
    const s = run(table({ config: { setsToWin: 2, winCheck: 'ownTurnOnly' }, seats }), { type: 'endTurn', seat: 0 });
    expect(types(s.last)).toEqual(['turnEnded', 'turnStarted', 'won']);
    expect(s).toMatchObject({ winner: 1, phase: 'over' });
  });
});
