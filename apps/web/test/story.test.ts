import { bankTotal, replay } from '@sauda/rules';
import { MODES } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { statsOf } from '../src/stats/compute.js';
import { moneyByTurn, titles } from '../src/stats/story.js';
import { finish } from './sim.js';

const game = (seed: string, n: number, rules = {}) => {
  const { record } = finish(seed, n, rules);
  return { record, stats: statsOf({ record, players: replay(record).players.map((p) => ({ key: p.id, name: p.name })) } as never) };
};
describe('the story of a finished game', () => {
  it('follows the money to exactly what lies in each bank', () => {
    for (const [i, m] of MODES.entries()) {
      const { record, stats } = game(`story${i}`, 2 + (i % 4), m.rules);
      const rows = moneyByTurn(stats);
      const end = replay(record);
      expect(rows.at(-1)).toEqual(end.players.map(bankTotal));
      expect(rows[0]).toEqual(end.players.map(() => 0));
      expect(rows.length).toBe(end.turn.number + 1);
      if (end.log.at(-1)?.type === 'won' && (end.log.at(-1) as { by: string }).by === 'sets') expect(rows.at(-1)![end.winner!]).toBeGreaterThanOrEqual(end.config.moneyToWin);
    }
  });
  it('gives everyone one title, no feat twice, and only to a record holder', () => {
    for (let i = 0; i < 12; i++) {
      const { stats } = game(`title${i}`, 2 + (i % 4));
      const got = titles(stats.players);
      expect(got).toHaveLength(stats.players.length);
      const named = got.map((t) => t.title).filter((t) => t !== 'Good sport');
      expect(new Set(named).size).toBe(named.length);
      got.forEach((t, seat) => { if (t.title === 'Rent collector') expect(stats.players[seat]!.rentCollected).toBe(Math.max(...stats.players.map((p) => p.rentCollected))); });
    }
  });
});
