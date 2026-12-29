import { DEFAULT_RULES, deckOf, settleRules, type GameState, type PlayerState, type RulesConfig } from '@sauda/contracts';
import { Rng } from './rng.js';
import { startTurn } from './turn.js';
import { begin, emit } from './tx.js';

export interface CreateGameInput {
  seed: string;
  players: { id: string; name: string }[];
  /** An option left out takes today's default. One given as undefined stays undefined (see replay). */
  config?: { [K in keyof RulesConfig]?: RulesConfig[K] | undefined };
  now: number;
}

export function createGame({ seed, players, config, now }: CreateGameInput): GameState {
  if (players.length < 2 || players.length > 5) throw new RangeError('Sauda needs two to five players');
  const rules = settleRules({ ...DEFAULT_RULES, ...config } as RulesConfig);
  const rng = Rng.fromSeed(seed);
  const seated = rng.shuffle([...players]);
  const drawPile = rng.shuffle(deckOf(rules.decks, rules.without).map((c) => c.id));
  const tx = begin({
    version: 0,
    seed,
    rng: rng.save(),
    config: rules,
    players: seated.map(({ id, name }, seat): PlayerState => ({
      seat, id, name, hand: [], bank: [], sets: [], connected: true, disconnectedAt: null, timeouts: 0,
    })),
    turn: { number: 1, seat: 0, playsUsed: 0, drawn: false, startedAt: now, deadline: null, extensionsUsed: 0, dryTurns: 0 },
    phase: 'awaitDraw',
    pending: null,
    drawPile,
    discard: [],
    nextSetId: 1,
    winner: null,
    log: [],
  }, now);
  for (let round = 0; round < rules.startHand; round++) {
    for (const p of tx.s.players) p.hand.push(drawPile.shift()!);
  }
  emit(tx, { type: 'dealt', seats: tx.s.players.map((p) => p.seat), perPlayer: rules.startHand });
  startTurn(tx, 0, 1);
  tx.s.log = tx.events;
  return tx.s;
}
