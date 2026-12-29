import { useMemo, useState, type PointerEvent } from 'react';
import type { RulesConfig } from '@sauda/contracts';
import { bankTotal } from '@sauda/rules';
import type { GameStats } from '../stats/compute.js';
import { moneyByTurn, titles } from '../stats/story.js';

const PLACE = ['1st', '2nd', '3rd', '4th', '5th'];
/** You, whoever won, and everybody else. A colour belongs to a person for the whole page. */
const YOU = '#B8402E', WINNER = '#3A5FB0', REST = '#857A6C';
const inkOf = (seat: number, you: number, winner: number) => (seat === you ? YOU : seat === winner ? WINNER : REST);

/** Everyone from first to last: how near they came, and what they will be remembered for. */
export function Standings({ stats, you, config }: { stats: GameStats; you: number; config: RulesConfig }) {
  const names = useMemo(() => titles(stats.players), [stats]);
  const goal = config.moneyToWin ?? 0;
  return (
    <ol className="standings">{[...stats.players].sort((a, b) => a.place - b.place).map((p, i) => {
      const money = bankTotal(stats.final[p.seat]!);
      const sets = p.heldSets.length;
      return (
        <li key={p.seat} className={p.won ? 'first' : ''} style={{ animationDelay: `${0.12 * i}s` }}>
          <b className="place">{PLACE[p.place - 1]}</b>
          <div>
            <h3>{p.seat === you ? 'You' : p.name}</h3>
            <p className="title-won"><strong>{names[p.seat]!.title}</strong> {names[p.seat]!.why}</p>
            <Meter label="Sets" now={sets} of={config.setsToWin} steps />
            {goal > 0 && <Meter label="Money" now={money} of={goal} />}
          </div>
        </li>
      );
    })}</ol>
  );
}

function Meter({ label, now, of, steps }: { label: string; now: number; of: number; steps?: boolean }) {
  const full = now >= of;
  return (
    <div className={`meter ${full ? 'full' : ''}`}>
      <span>{label}</span>
      <i aria-hidden="true" className={steps ? 'steps' : ''}>{steps ? Array.from({ length: of }, (_, k) => <u key={k} className={k < now ? 'on' : ''} />) : <u className="on" style={{ width: `${Math.min(100, (now / of) * 100)}%` }} />}</i>
      <b>{now} of {of}</b>
    </div>
  );
}

const H = 250, L = 30, R = 92, T = 14, B = 30;
/** Money in the bank after every turn. Two lines matter, yours and the winner's; the others stay quiet. */
export function MoneyRace({ stats, you, goal }: { stats: GameStats; you: number; goal: number }) {
  const rows = useMemo(() => moneyByTurn(stats), [stats]);
  const [turn, setTurn] = useState<number | null>(null);
  // Drawn narrower on a phone, so its words stay as big as the rest of the page.
  const [W] = useState(() => (innerWidth < 600 ? 390 : 600));
  const last = rows.length - 1;
  const top = Math.ceil((Math.max(goal, ...rows.flat()) + 1) / 5) * 5;
  const x = (t: number) => L + (t / Math.max(1, last)) * (W - L - R);
  const y = (n: number) => T + (1 - n / top) * (H - T - B);
  const nameOf = (seat: number) => (seat === you ? 'You' : stats.players[seat]!.name);
  const order = stats.players.map((p) => p.seat).sort((a, b) => rank(a) - rank(b));
  function rank(seat: number) { return seat === you ? 2 : seat === stats.winner ? 1 : 0; }
  // Names at the line ends, pushed apart so none covers another.
  const ends = stats.players.map((p) => ({ seat: p.seat, y: y(rows[last]![p.seat]!) })).sort((a, b) => a.y - b.y || rank(b.seat) - rank(a.seat));
  for (let i = 1; i < ends.length; i++) ends[i]!.y = Math.max(ends[i]!.y, ends[i - 1]!.y + 19);
  for (let i = ends.length - 1, floor = H - B; i >= 0; i--, floor -= 19) ends[i]!.y = Math.min(ends[i]!.y, floor);
  const find = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * W;
    setTurn(Math.min(last, Math.max(0, Math.round(((at - L) / (W - L - R)) * last))));
  };
  const seen = turn ?? last;
  return (
    <figure className="race">
      <figcaption>
        <h2>The money race</h2>
        <p>Crore in each bank, turn by turn. Touch the lines to look back.</p>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Money in the bank over ${last} turns. At the end: ${stats.players.map((p) => `${nameOf(p.seat)} ${rows[last]![p.seat]} crore`).join(', ')}.`} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setTurn(null)}>
        {Array.from({ length: Math.floor(top / 10) + 1 }, (_, k) => k * 10).filter((n) => n !== goal).map((n) => <g key={n}><line className="grid" x1={L} x2={W - R} y1={y(n)} y2={y(n)} /><text x={L - 7} y={y(n) + 5} textAnchor="end">{n}</text></g>)}
        {goal > 0 && <g><line className="goal" x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} /><text className="goal-word" x={L + 6} y={y(goal) - 7}>{goal} crore to win</text><text x={L - 7} y={y(goal) + 5} textAnchor="end">{goal}</text></g>}
        <text x={L} y={H - 6}>Start</text><text x={W - R} y={H - 6} textAnchor="end">Turn {last}</text>
        {order.map((seat) => <path key={seat} className="run" pathLength={1} d={rows.map((r, t) => `${t ? 'L' : 'M'}${x(t).toFixed(1)} ${y(r[seat]!).toFixed(1)}`).join('')} stroke={inkOf(seat, you, stats.winner)} strokeWidth={rank(seat) ? 3.5 : 2} />)}
        {turn !== null && <line className="now" x1={x(turn)} x2={x(turn)} y1={T} y2={H - B} />}
        {order.map((seat) => <circle key={seat} cx={x(seen)} cy={y(rows[seen]![seat]!)} r={rank(seat) ? 6 : 4.5} fill={inkOf(seat, you, stats.winner)} />)}
        {ends.map((e) => <text key={e.seat} className={rank(e.seat) ? 'end main-end' : 'end'} x={W - R + 11} y={e.y + 5}>{short(nameOf(e.seat))}</text>)}
      </svg>
      <p className="read" aria-live="off"><b>{turn === null ? 'At the end' : turn ? `After turn ${turn}` : 'At the start'}</b>{stats.players.map((p) => <span key={p.seat}><i style={{ background: inkOf(p.seat, you, stats.winner) }} />{nameOf(p.seat)} {rows[seen]![p.seat]}</span>)}</p>
    </figure>
  );
}
const short = (n: string) => (n.length > 9 ? `${n.slice(0, 8)}.` : n);
