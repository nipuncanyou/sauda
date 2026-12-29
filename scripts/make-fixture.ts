/** Writes fixtures/games/four-players.json: a whole game, chosen moves and the expected final hash. Run: pnpm tsx scripts/make-fixture.ts */
import { writeFileSync } from 'node:fs';
import { DEFAULT_RULES, GameRecord, type Action, type GameState } from '../packages/contracts/src/index.js';
import { applyAction, createGame, fullGroups, legalActions, stateHash } from '../packages/rules/src/index.js';

const players = ['Asha', 'Bilal', 'Chitra', 'Dev'].map((name) => ({ id: `fixture-${name}`, name }));
/** Prefers moves that show the game off: properties, charges, steals, then banking. */
const RANK = ['nahi', 'pay', 'layProperty', 'build', 'kabza', 'chori', 'adlaBadli', 'rent', 'vasooli', 'shagun', 'chalo', 'accept', 'bank', 'draw', 'discard', 'endTurn'];
const rank = (a: Action) => { const i = RANK.indexOf(a.type); return i < 0 ? 99 : i; };

let best: { seed: string; actions: { action: Action; at: number }[]; state: GameState } | null = null;
let bestScore = -1;
for (let n = 1; n <= 400; n++) {
  const seed = `sauda-fixture-${n}`;
  let s = createGame({ seed, players, now: 0 });
  const actions: { action: Action; at: number }[] = [];
  let now = 0;
  while (s.phase !== 'over' && actions.length < 1200) {
    now += 1500;
    const seat = s.players.find((p) => legalActions(s, p.seat).length > 0)!.seat;
    const action = legalActions(s, seat).filter((m) => !['moveWild', 'moveBuildings', 'extend'].includes(m.type)).sort((a, b) => rank(a) - rank(b))[0]!;
    const r = applyAction(s, action, { now });
    if (!r.ok) throw new Error(`${seed}: ${r.code}`);
    actions.push({ action, at: now });
    s = r.state;
  }
  if (s.phase !== 'over') continue;
  const kinds = new Set(s.log.map((e) => e.type)).size;
  const score = kinds * 1000 - Math.abs(s.turn.number - 45);
  if (score > bestScore && fullGroups(s.players[s.winner!]!).length >= 3) { bestScore = score; best = { seed, actions, state: s }; }
}
if (!best) throw new Error('no finished game found');
const record = GameRecord.parse({ seed: best.seed, startedAt: 0, config: DEFAULT_RULES, players, actions: best.actions, finalHash: stateHash(best.state) });
writeFileSync('fixtures/games/four-players.json', JSON.stringify(record) + '\n');
console.log(best.seed, `${best.actions.length} actions`, `${best.state.turn.number} turns`, [...new Set(best.state.log.map((e) => e.type))].join(' '));
