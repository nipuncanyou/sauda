import { DECK, DEFAULT_RULES, GROUPS, type GameState, type PlayerAction } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions } from '../src/index.js';
import { Rng } from '../src/rng.js';
import { act, cash, GEHRA, LAAL, prop, run, T0, table } from './helper.js';

/** Everything a player could try with the cards in sight, legal or not; not pay or discard. */
function everything(s: GameState, seat: number): PlayerAction[] {
  const all: PlayerAction[] = [{ type: 'draw', seat }, { type: 'endTurn', seat }, { type: 'extend', seat }];
  const seats = [0, 1, 2, 3, 4];
  const table = s.players.flatMap((p) => p.sets.flatMap((x) => x.cards));
  const mine = s.players[seat]!.sets.flatMap((x) => x.cards);
  const sets = s.players.flatMap((p) => p.sets.map((x) => x.id));
  const doubles = [[], [act('doGuna')], [act('doGuna', 2)], [act('doGuna'), act('doGuna', 2)]];
  for (const against of seats) all.push({ type: 'accept', seat, against });
  for (const a of sets) for (const b of sets) all.push({ type: 'moveBuildings', seat, fromSet: a, toSet: b });
  for (const card of mine) for (const group of GROUPS) all.push({ type: 'moveWild', seat, card, group });
  for (const card of s.players[seat]!.hand) {
    all.push({ type: 'bank', seat, card }, { type: 'chalo', seat, card }, { type: 'shagun', seat, card });
    for (const group of GROUPS) {
      all.push({ type: 'layProperty', seat, card, group });
      for (const d of doubles) for (const target of [null, ...seats]) all.push({ type: 'rent', seat, card, group, doubles: d, target });
    }
    for (const setId of sets) all.push({ type: 'build', seat, card, setId });
    for (const target of seats) {
      all.push({ type: 'vasooli', seat, card, target }, { type: 'nahi', seat, card, against: target });
      for (const setId of sets) all.push({ type: 'kabza', seat, card, target, setId });
      if (card.startsWith('act-chori')) for (const take of table) all.push({ type: 'chori', seat, card, target, take });
      if (card.startsWith('act-adla')) for (const take of table) for (const give of mine) all.push({ type: 'adlaBadli', seat, card, target, take, give });
    }
  }
  return all;
}

const key = (a: PlayerAction) => JSON.stringify(a, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) :
  Array.isArray(v) ? [...v].sort() : v);

function agrees(s: GameState): void {
  for (let seat = 0; seat < s.players.length; seat++) {
    const listed = legalActions(s, seat).filter((a) => a.type !== 'pay' && a.type !== 'discard').map(key);
    expect(new Set(listed).size).toBe(listed.length);
    const accepted = everything(s, seat).filter((a) => applyAction(s, a, { now: T0 }).ok).map(key);
    expect(listed.sort()).toEqual([...new Set(accepted)].sort());
  }
}

describe('legalActions', () => {
  it('lists exactly what the engine accepts, through whole games', () => {
    const rng = Rng.fromSeed('legal');
    for (let g = 0; g < 8; g++) {
      let s = createGame({ seed: `legal${g}`, players: [0, 1, 2].map((i) => ({ id: `${i}`, name: `${i}` })), now: T0 });
      for (let i = 0; i < 150 && s.phase !== 'over'; i++) {
        agrees(s);
        const moves = s.players.flatMap((p) => legalActions(s, p.seat));
        const r = applyAction(s, moves[rng.below(moves.length)]!, { now: T0 });
        if (r.ok) s = r.state;
      }
    }
  });

  it('covers the rarer cards', () => {
    const s = table({ seats: [
      { hand: [act('kabza'), act('adlaBadli'), act('makan', 2), act('hotel'), act('hotel', 2), 'rent-any-01', 'rent-laal-peela-01', act('doGuna'), act('doGuna', 2)],
        sets: [{ group: 'laal', cards: LAAL, house: act('makan') }, { group: 'gehra', cards: ['wild-any-01', prop('mum')] }, { group: 'peela', cards: [], house: act('makan', 3) }] },
      { sets: [{ group: 'hara', cards: [prop('ben'), prop('hyd'), prop('che')] }, { group: 'gehra', cards: [prop('del')] }] },
      { sets: [{ group: 'peela', cards: [prop('kol'), 'wild-any-02'] }] },
    ] });
    agrees(s);
    for (const playsUsed of [1, 2, 3]) agrees({ ...s, turn: { ...s.turn, playsUsed } });
    expect(legalActions(s, 0).filter((a) => a.type === 'rent' && a.doubles.length === 2).length).toBeGreaterThan(0);
  });

  it('offers one payment, one discard, and nothing to those not asked', () => {
    const owing = run(table({ seats: [{ hand: [act('vasooli')] }, { bank: [cash(10), cash(5)] }] }),
      { type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 }, { type: 'accept', seat: 1, against: 0 });
    expect(legalActions(owing, 1)).toEqual([{ type: 'pay', seat: 1, cards: [cash(5)] }]);
    expect(legalActions(owing, 0)).toEqual([]);
    const full = table({ phase: 'discard', seats: [{ hand: DECK.slice(0, 8).map((c) => c.id) }, {}] });
    expect(legalActions(full, 0)).toEqual([{ type: 'discard', seat: 0, cards: ['cash-01-01'] }]);
    expect(legalActions(full, 1)).toEqual([]);
    expect(legalActions(full, 4)).toEqual([]);
  });

  it('offers nothing when the game is over', () => {
    const s = table({ config: { ...DEFAULT_RULES, setsToWin: 1, moneyToWin: 0 }, seats: [{ hand: [prop('mum')], sets: [{ group: 'gehra', cards: [GEHRA[1]!] }] }, {}] });
    const over = run(s, { type: 'layProperty', seat: 0, card: prop('mum'), group: 'gehra' });
    expect(legalActions(over, 0)).toEqual([]);
  });
});
