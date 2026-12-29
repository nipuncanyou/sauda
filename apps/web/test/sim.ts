import { DEFAULT_RULES, settleRules, type GameEvent, type GameRecord, type GameState, type RulesConfig, type StateView } from '@sauda/contracts';
import { applyAction, createGame, eventsFor, nextDeadline, stateFromView, stateHash, viewFor } from '@sauda/rules';
import { decide, Dice } from '@sauda/rules';

export interface Step { events: GameEvent[]; view: StateView; state: GameState }

/** A whole game between bots, as seat `you` sees it. */
export function* simulate(seed: string, n: number, rules: Partial<RulesConfig> = {}, you = 0): Generator<Step, GameRecord> {
  const players = Array.from({ length: n }, (_, i) => ({ id: `player-${i}`, name: ['Nipun', 'Meher', 'Kabir', 'Tara', 'Farhan'][i]! }));
  const dice = new Dice([...seed].reduce((k, c) => k * 31 + c.charCodeAt(0), 7) | 0);
  const config = settleRules({ ...DEFAULT_RULES, ...rules });
  let now = 1000;
  let state = createGame({ seed, players, config, now });
  const record: GameRecord = { seed, startedAt: now, config, players, actions: [], finalHash: '' };
  yield { events: eventsFor(state.log, you, config), view: viewFor(state, you), state };
  for (let i = 0; i < 6000 && state.phase !== 'over'; i++) {
    now += 700;
    const seats = state.players.map((p) => p.seat).sort(() => dice.next() - 0.5);
    let action = null;
    for (const s of seats) { action = decide(stateFromView(viewFor(state, s)), s, dice); if (action) break; }
    if (!action) { now = Math.max(now, nextDeadline(state)!) + 1; action = { type: 'timeout' as const }; }
    const r = applyAction(state, action, { now });
    if (!r.ok) throw new Error(`bot made a move the rules refuse: ${r.code} ${JSON.stringify(action)}`);
    record.actions.push({ at: now, action });
    state = r.state;
    yield { events: eventsFor(r.events, you, config), view: viewFor(state, you), state };
  }
  record.finalHash = stateHash(state);
  return record;
}
export function finish(seed: string, n: number, rules: Partial<RulesConfig> = {}): { record: GameRecord; last: Step } {
  const g = simulate(seed, n, rules);
  let last!: Step;
  for (;;) { const x = g.next(); if (x.done) return { record: x.value, last }; last = x.value; }
}
