/** How long games last with the computer players people really meet. `pnpm exec tsx packages/sim/src/lengths.ts <games> <mode> [money]` */
import { MODES, type RulesConfig } from '@sauda/contracts';
import { applyAction, createGame, decide, Dice, nextDeadline } from '@sauda/rules';

const [, , games = '200', id = 'classic', money] = process.argv;
const rules: Partial<RulesConfig> = { ...MODES.find((m) => m.id === id)!.rules, ...(money ? { moneyToWin: Number(money) } : {}) };
for (const n of [2, 3, 4, 5]) {
  const turns: number[] = [];
  const by: Record<string, number> = {};
  for (let g = 0; g < Number(games); g++) {
    let s = createGame({ seed: `len${id}${n}-${g}`, players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: rules, now: 0 });
    const dice = new Dice(g + 1);
    let now = 0;
    while (s.phase !== 'over' && s.turn.number <= 600) {
      const seat = s.pending ? s.players.findIndex((p) => decide(s, p.seat, dice) !== null) : s.turn.seat;
      const a = seat < 0 ? null : decide(s, seat, dice);
      const r = a && applyAction(s, a, { now: ++now });
      if (r && r.ok) { s = r.state; continue; }
      now = nextDeadline(s) ?? now + 1000;
      const t = applyAction(s, { type: 'timeout' }, { now });
      if (!t.ok) throw new Error(`stuck: ${t.code}`);
      s = t.state;
    }
    const e = s.log.at(-1);
    const how = s.phase !== 'over' ? 'endless' : e?.type === 'won' ? e.by : '?';
    by[how] = (by[how] ?? 0) + 1;
    turns.push(s.turn.number);
  }
  turns.sort((a, b) => a - b);
  const at = (q: number) => turns[Math.min(turns.length - 1, Math.floor(q * turns.length))];
  console.log(`${id} ${n} players: median ${at(0.5)} turns, 9 in 10 under ${at(0.9)}, longest ${turns.at(-1)}, ${JSON.stringify(by)}`);
}
