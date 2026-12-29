import { StateView, type GameEvent, type GameState } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { applyAction, createGame, eventsFor, legalActions, nextDeadline, stateFromView, viewFor } from '../src/index.js';

/** Plays by a fixed rule and hands every state to `look`. */
function play(seed: string, look: (s: GameState, events: GameEvent[]) => void): GameState {
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id: `secret-${id}`, name: id.toUpperCase() }));
  let s = createGame({ seed, players, now: 0 });
  let now = 0;
  look(s, s.log);
  for (let i = 0; i < 900 && s.phase !== 'over'; i++) {
    now += 10;
    const seat = s.players.findIndex((p) => legalActions(s, p.seat).length > 0);
    const moves = legalActions(s, seat).filter((m) => m.type !== 'moveWild' && m.type !== 'extend' && m.type !== 'moveBuildings');
    const plays = moves.filter((m) => m.type !== 'endTurn');
    const pick = plays[(i * 7) % Math.max(1, plays.length)] ?? moves[0]!;
    const r = applyAction(s, pick, { now });
    if (!r.ok) throw new Error(r.code);
    s = r.state;
    look(s, r.events);
  }
  return s;
}

describe('views', () => {
  it('never contain a hidden card, the seed, the generator or a player id', () => {
    let checked = 0;
    for (const seed of ['v1', 'v2', 'v3']) {
      play(seed, (s, events) => {
        if (s.phase === 'over') return;
        for (const { seat } of s.players) {
          const sent = JSON.stringify([viewFor(s, seat), eventsFor(events, seat, s.config)]);
          const hidden = [...s.drawPile, ...s.players.filter((p) => p.seat !== seat).flatMap((p) => p.hand)];
          for (const id of hidden) {
            // A card named by a public event this very step, such as a discard that was reshuffled, is already known.
            const isPublic = events.some((e) => e.type !== 'drew' && JSON.stringify(e).includes(`"${id}"`));
            if (!isPublic && sent.includes(`"${id}"`)) throw new Error(`${id} leaked to seat ${seat} after ${events.map((e) => e.type)}`);
            checked++;
          }
          expect(sent).not.toContain(s.rng);
          expect(sent).not.toContain('secret-');
          expect(sent).not.toContain(`"${s.seed}"`);
        }
      });
    }
    expect(checked).toBeGreaterThan(10_000);
  });
  it('fit the schema and give the same legal moves as the real state', () => {
    play('v4', (s) => {
      for (const { seat } of s.players) {
        const view = viewFor(s, seat);
        StateView.parse(view);
        expect(legalActions(stateFromView(view), seat)).toEqual(legalActions(s, seat));
      }
      expect(nextDeadline(stateFromView(viewFor(s, 0)))).toEqual(nextDeadline(s));
    });
  });
});
