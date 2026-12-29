import type { GameState, PlayerAction } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { applyAction, countsFrom, createGame, decide, Dice, fullGroups, stateFromView, viewFor } from '../src/index.js';
import { GEHRA, table } from './helper.js';

/** What a bot does when it is given its own view, as on the server. */
const choose = (s: GameState, seat: number, dice: Dice): PlayerAction | null => {
  const view = viewFor(s, seat);
  return decide(stateFromView(view), seat, dice, countsFrom(view));
};
const waiting = (s: GameState): number =>
  s.pending ? (s.pending.targets.find((t) => t.status === 'countered') ? s.pending.source : s.pending.targets.find((t) => t.status === 'deciding' || t.status === 'paying')!.seat) : s.turn.seat;

describe('a bot that sees only its own view', () => {
  it('knows there are cards to draw when nothing has been discarded yet', () => {
    const s = table({ seats: [{ hand: ['act-chalo-01'] }, {}] });
    expect(viewFor(s, 0).drawCount).toBeGreaterThan(0);
    for (let seed = 0; seed < 50; seed++) expect(choose(s, 0, new Dice(seed))?.type).toBe('chalo');
  });
  it('charges a rival whose money is hidden', () => {
    const s = table({ config: { closedBanks: true }, seats: [{ hand: ['rent-hara-gehra-01'], sets: [{ group: 'gehra', cards: GEHRA }] }, { bank: ['cash-05-01', 'cash-04-01'] }] });
    for (let seed = 0; seed < 50; seed++) expect(choose(s, 0, new Dice(seed))?.type).toBe('rent');
  });
  it('never fidgets: no wild moved for nothing, no time taken it does not need', () => {
    const config = { stuckGame: 'tiebreak' as const, roundLimit: 20 };
    let moves = 0;
    for (let game = 0; game < 12; game++) {
      let now = 1_000_000;
      const dice = new Dice(game);
      let s = createGame({ seed: `calm-${game}`, players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })), config, now });
      while (s.phase !== 'over') {
        const seat = waiting(s);
        const action = choose(s, seat, dice)!;
        expect(['extend', 'moveBuildings']).not.toContain(action.type);
        const full = (x: GameState) => fullGroups(x.players[seat]!).length;
        const before = full(s);
        const r = applyAction(s, action, { now: (now += 500) });
        if (!r.ok) throw new Error(`${action.type}: ${r.code}`);
        s = r.state;
        if (action.type === 'moveWild') expect(full(s)).toBeGreaterThanOrEqual(before);
        moves++;
      }
    }
    expect(moves).toBeGreaterThan(500);
  });
});
