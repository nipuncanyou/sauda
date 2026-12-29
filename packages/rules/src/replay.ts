import type { GameRecord, GameState } from '@sauda/contracts';
import { applyAction } from './apply.js';
import { createGame } from './create.js';
import { hash128, toHex } from './rng.js';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const entries = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join()}}`;
}

/** 32 hex digits over the whole state, log included. Detects differences; it is not a security hash. */
export const stateHash = (state: GameState): string => toHex(hash128(canonical(state)));

/** `record.players` is the list given to createGame, before seats were drawn. The caller compares finalHash. */
export function replay(record: GameRecord): GameState {
  // A record from before the money rule keeps the name missing: createGame would fill in today's 20, and a 0 would change its hash.
  const config = { moneyToWin: undefined, ...record.config };
  let state = createGame({ seed: record.seed, players: record.players, config, now: record.startedAt });
  record.actions.forEach(({ at, action }, i) => {
    const result = applyAction(state, action, { now: at });
    if (!result.ok) throw new Error(`action ${i} (${action.type}) rejected: ${result.code}`);
    state = result.state;
  });
  return state;
}
