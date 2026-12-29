import { DEFAULT_RULES, GameRecord, MODES, type GameRecord as Record } from '@sauda/contracts';
import { expect, it } from 'vitest';
import { createGame, replay, viewFor } from '../src/index.js';
import { AASMAN, act, cash, GEHRA, LAAL, MITTI, prop, run, table, types } from './helper.js';

const two = [{ group: 'mitti' as const, cards: MITTI }, { group: 'aasman' as const, cards: AASMAN }];
const three = [...two, { group: 'laal' as const, cards: LAAL }];
const money = { config: { moneyToWin: 20 } };
const twenty = [cash(10), cash(5), cash(5, 2)];

it('asks for 3 sets and 20 crore in the normal game', () => {
  expect(DEFAULT_RULES).toMatchObject({ setsToWin: 3, moneyToWin: 20 });
  expect(MODES[0]!.rules).toEqual({});
});
it('does not end on the last set while the bank is short, and ends when the money goes in', () => {
  const s = run(table({ ...money, seats: [{ hand: [prop('del'), cash(5)], bank: [cash(10), cash(5, 2)], sets: [...two, { group: 'gehra', cards: [GEHRA[0]!] }] }, {}] }),
    { type: 'layProperty', seat: 0, card: prop('del'), group: 'gehra' });
  expect(s.phase).toBe('action');
  const end = run(s, { type: 'bank', seat: 0, card: cash(5) });
  expect(end).toMatchObject({ phase: 'over', winner: 0 });
  expect(end.last.at(-1)).toMatchObject({ type: 'won', by: 'sets', money: 20 });
});
it('does not end on 20 crore without the sets, and ends when the last set is laid', () => {
  const s = table({ ...money, seats: [{ hand: [prop('del'), cash(1)], bank: twenty, sets: [...two, { group: 'gehra', cards: [GEHRA[0]!] }] }, {}] });
  expect(run(s, { type: 'bank', seat: 0, card: cash(1) }).phase).toBe('action');
  expect(run(s, { type: 'layProperty', seat: 0, card: prop('del'), group: 'gehra' })).toMatchObject({ phase: 'over', winner: 0 });
});
it('19 crore is not enough', () => {
  const s = run(table({ ...money, seats: [{ hand: [cash(4)], bank: [cash(10), cash(5)], sets: three }, {}] }), { type: 'bank', seat: 0, card: cash(4) });
  expect(s.phase).toBe('action');
});
it('being paid can win the game', () => {
  const s = run(table({ ...money, seats: [{ hand: [act('vasooli')], bank: [cash(10), cash(5)], sets: three }, { bank: [cash(5, 2)] }] }),
    { type: 'vasooli', seat: 0, card: act('vasooli'), target: 1 }, { type: 'accept', seat: 1, against: 0 });
  const end = s.phase === 'over' ? s : run(s, { type: 'pay', seat: 1, cards: [cash(5, 2)] });
  expect(end).toMatchObject({ phase: 'over', winner: 0 });
  expect(types(end.last)).toContain('paid');
});
it('counts money cards and banked action cards, never cards on the table', () => {
  const s = run(table({ ...money, seats: [{ hand: [act('kabza')], bank: [cash(10), cash(5)], sets: three }, {}] }), { type: 'bank', seat: 0, card: act('kabza') });
  expect(s).toMatchObject({ phase: 'over', winner: 0 });
});
it('a game kept from before the rule is replayed without it', () => {
  const { moneyToWin: _, ...old } = DEFAULT_RULES;
  const record: Record = GameRecord.parse({ seed: 'old', startedAt: 0, config: old, players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], actions: [], finalHash: '' });
  expect(replay(record).config).not.toMatchObject({ moneyToWin: 20 });
  expect(createGame({ seed: 'new', players: record.players, now: 0 }).config.moneyToWin).toBe(20);
});
it('does not tell a rival how close the money is while banks are closed', () => {
  const v = viewFor(table({ ...money, seats: [{ bank: twenty, sets: two }, {}] }), 1);
  expect(v.players[0]).toMatchObject({ bankCount: 3 });
  expect(JSON.stringify(v.players[0]!.bank ?? [])).not.toContain('cash');
});
