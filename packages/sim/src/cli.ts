/** pnpm sim --games N --seed S [--players 2-5|mixed] [--workers W] [--table mixed|all|<policy>] [--rules default|varied|options|<mode id>] */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { MODES } from '@sauda/contracts';
import { playGame, rulesFor, type GameResult } from './game.js';
import { POLICY_NAMES, type PolicyName } from './policies.js';

interface Job { games: number; seed: string; players: number | null; table: 'mixed' | 'all' | PolicyName; rules: string }
type Row = Pick<GameResult, 'players' | 'table' | 'winner' | 'winnerPolicy' | 'turns' | 'steps' | 'dead' | 'by' | 'stalled'> & { seed: string };
type Fail = Pick<GameResult, 'seed' | 'problems' | 'threw' | 'record'>;
interface Batch { rows: Row[]; fails: Fail[]; counts: Record<string, number> }

const DEEP_EVERY = 50;
const TABLES: readonly (PolicyName | null)[] = [null, null, null, null, null, ...POLICY_NAMES];

/** Game `i` depends only on the job, never on which worker plays it. */
function run(job: Job, i: number): GameResult {
  const seed = `${job.seed}:${i}`;
  const table = job.table === 'all' ? TABLES[Math.floor(i / 4) % TABLES.length]! : job.table === 'mixed' ? null : job.table;
  return playGame({
    seed, players: job.players ?? 2 + (i % 4), table, deep: i % DEEP_EVERY === 0,
    config: rulesFor(job.rules, seed),
  });
}

function worker(): void {
  const { job, next } = workerData as { job: Job; next: SharedArrayBuffer };
  const counter = new Int32Array(next);
  for (;;) {
    const from = Atomics.add(counter, 0, 50);
    if (from >= job.games) break;
    const batch: Batch = { rows: [], fails: [], counts: {} };
    for (let i = from; i < Math.min(from + 50, job.games); i++) {
      const g = run(job, i);
      batch.rows.push({ players: g.players, table: g.table, winner: g.winner, winnerPolicy: g.winnerPolicy, turns: g.turns, steps: g.steps, dead: g.dead, by: g.by, stalled: g.stalled, seed: g.seed });
      for (const [k, n] of Object.entries(g.counts)) batch.counts[k] = (batch.counts[k] ?? 0) + n;
      if (g.problems.length) batch.fails.push({ seed: g.seed, problems: g.problems, threw: g.threw, record: g.record });
    }
    parentPort!.postMessage(batch);
  }
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
function lengths(rows: Row[]): string {
  const t = rows.map((r) => r.turns).sort((a, b) => a - b);
  const at = (q: number): number => t[Math.min(t.length - 1, Math.floor(q * t.length))] ?? 0;
  return `games ${String(t.length).padStart(6)}  mean ${(t.reduce((a, b) => a + b, 0) / t.length).toFixed(1).padStart(6)}  median ${String(at(0.5)).padStart(4)}  p99 ${String(at(0.99)).padStart(4)}  max ${String(at(1)).padStart(5)}  over 200: ${t.filter((x) => x > 200).length}  dead: ${rows.filter((r) => r.dead).length}`;
}

const rate = (k: number, n: number): string => `${(100 * k / n).toFixed(2)}% (se ${(100 * Math.sqrt((k / n) * (1 - k / n) / n)).toFixed(2)})`;
const share = (rows: Row[], label: string): string => {
  const k = rows.filter((r) => r.dead).length;
  const empty = rows.filter((r) => r.dead === 'empty').length;
  return rows.length ? `${label.padEnd(8)} ${rows.length} games  every hand empty ${empty}, ${rate(empty, rows.length)}  either kind ${k}, ${rate(k, rows.length)}` : '';
};

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const opt = (name: string, fallback: string): string => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? fallback : args[i + 1] ?? fallback;
  };
  const players = opt('players', 'mixed');
  const job: Job = {
    games: Number(opt('games', '1000')), seed: opt('seed', '1'), players: players === 'mixed' ? null : Number(players),
    table: opt('table', 'all') as Job['table'], rules: opt('rules', 'default'),
  };
  const n = Math.max(1, Number(opt('workers', String(Math.min(4, cpus().length - 2)))));
  if (!(job.games > 0) || (job.players !== null && !(job.players >= 2 && job.players <= 5))
    || !['mixed', 'all', ...POLICY_NAMES].includes(job.table) || !['default', 'varied', 'options', ...MODES.map((m) => m.id as string)].includes(job.rules)) {
    console.error('usage: pnpm sim --games N --seed S [--players 2-5|mixed] [--workers W] [--table mixed|all|policy] [--rules default|varied|options|<mode id>]');
    process.exit(2);
  }
  const t0 = performance.now();
  const next = new SharedArrayBuffer(4);
  const rows: Row[] = [];
  const fails: Fail[] = [];
  const counts: Record<string, number> = {};
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { job, next } });
    w.on('message', (b: Batch) => {
      rows.push(...b.rows); fails.push(...b.fails);
      for (const [k, c] of Object.entries(b.counts)) counts[k] = (counts[k] ?? 0) + c;
    });
    w.on('error', fail);
    w.on('exit', (code) => (code ? fail(new Error(`worker exit ${code}`)) : done()));
  })));
  const secs = (performance.now() - t0) / 1000;

  console.log(`${rows.length} games, seed ${job.seed}, tables ${job.table}, rules ${job.rules}, ${n} workers, ${secs.toFixed(1)} s, ${rows.reduce((a, r) => a + r.steps, 0)} actions`);
  if (rows.length !== job.games) { console.log(`MISSING GAMES: wanted ${job.games}`); process.exitCode = 1; }
  console.log('\nWins by seat (share, standard error)');
  for (const p of [2, 3, 4, 5]) {
    const all = rows.filter((r) => r.players === p && r.winner !== null);
    if (!all.length) continue;
    const se = Math.sqrt((1 / p) * (1 - 1 / p) / all.length);
    const share = Array.from({ length: p }, (_, s) => all.filter((r) => r.winner === s).length / all.length);
    const band = p === 4 ? [0.22, 0.28] : p === 5 ? [0.17, 0.23] : null;
    const verdict = band ? (share.every((x) => x >= band[0]! && x <= band[1]!) ? 'in band' : `OUT OF BAND ${pct(band[0]!)} to ${pct(band[1]!)}`) : 'no band set';
    console.log(`  ${p} players  ${share.map(pct).join('  ')}  se ${pct(se)}  n ${all.length}  ${verdict}`);
  }
  console.log('\nTurns by table');
  for (const t of ['mixed', ...POLICY_NAMES]) { const x = rows.filter((r) => r.table === t); if (x.length) console.log(`  ${t.padEnd(8)} ${lengths(x)}`); }
  console.log(`  ${'all'.padEnd(8)} ${lengths(rows)}`);
  console.log('Turns by player count');
  for (const p of [2, 3, 4, 5]) { const x = rows.filter((r) => r.players === p); if (x.length) console.log(`  ${p}        ${lengths(x)}`); }
  if (args.includes('--coverage')) console.log('\n' + Object.entries(counts).sort().map(([k, v]) => `${k} ${v}`).join('\n'));

  const kinds = new Map<string, { n: number; example: Fail }>();
  for (const f of fails) {
    const k = f.problems[0]!.split(':')[0]!;
    const x = kinds.get(k);
    if (x) { x.n++; if (f.record.actions.length < x.example.record.actions.length) x.example = f; } else kinds.set(k, { n: 1, example: f });
  }
  const threw = fails.filter((f) => f.threw).length;
  const endless = fails.filter((f) => f.problems[0]!.startsWith('endless')).length;
  console.log(`\nExceptions ${threw}, games with a broken rule ${fails.length - threw - endless}, games that never ended ${endless}`);
  const dead = rows.filter((r) => r.dead);
  const long = rows.filter((r) => r.turns > 200);
  console.log(`Positions nobody can ever win (both piles empty, no arrangement of wilds wins): ${dead.length} of ${rows.length}, ${rate(dead.length, rows.length)}`);
  if (dead.length) {
    console.log(`  every hand empty ${dead.filter((r) => r.dead === 'empty').length}, hands holding only cards that change nothing ${dead.filter((r) => r.dead === 'held').length}`);
    console.log(`  ${['mixed', ...POLICY_NAMES].map((t) => share(rows.filter((r) => r.table === t), t)).filter(Boolean).join('\n  ')}`);
    console.log(`  ${[2, 3, 4, 5].map((p) => share(rows.filter((r) => r.players === p), `${p} seats`)).filter(Boolean).join('\n  ')}`);
    console.log(`  seeds ${dead.slice(0, 5).map((r) => r.seed).join(' ')}`);
  }
  const tie = rows.filter((r) => r.by === 'tiebreak');
  const line = (x: Row[], label: string): string => {
    const k = x.filter((r) => r.by === 'tiebreak').length;
    return x.length ? `  ${label.padEnd(8)} ${k} of ${x.length}, ${rate(k, x.length)}` : '';
  };
  console.log(`Decided by the tiebreaker: ${tie.length} of ${rows.length}, ${rate(tie.length, rows.length)}; ${tie.filter((r) => !r.dead).length} of them while a win with sets was still possible`);
  for (const t of ['mixed', ...POLICY_NAMES]) { const l = line(rows.filter((r) => r.table === t), t); if (l) console.log(l); }
  for (const p of [2, 3, 4, 5]) { const l = line(rows.filter((r) => r.players === p), `${p} seats`); if (l) console.log(l); }
  const rounds = rows.filter((r) => r.by === 'rounds').length;
  console.log(`Decided by the round limit: ${rounds} of ${rows.length}, ${rate(rounds, rows.length)}`);
  if (rounds) for (const p of [2, 3, 4, 5]) { const x = rows.filter((r) => r.players === p); if (x.length) console.log(`  ${p} seats  ${rate(x.filter((r) => r.by === 'rounds').length, x.length)}`); }
  const stalled = rows.filter((r) => r.stalled);
  console.log(`Unwinnable and still undecided 200 turns later: ${stalled.length}${stalled.length ? ` (seeds ${stalled.slice(0, 5).map((r) => r.seed).join(' ')})` : ''}`);
  console.log(`Games over 200 turns: ${long.length}${long.length ? ` (seeds ${long.slice(0, 5).map((r) => r.seed).join(' ')})` : ''}`);
  // 1: a broken rule or an exception. 3: every rule held, but the brief's "every game ends in under 200 turns" did not.
  if (threw || fails.length > endless) process.exitCode = 1;
  if (!process.exitCode && (stalled.length || long.length)) process.exitCode = 3;
  if (fails.length) {
    const all = new Map<string, number>();
    for (const f of fails) for (const m of new Set(f.problems)) { const k = m.replace(/[\d]+/g, '#').slice(0, 90); all.set(k, (all.get(k) ?? 0) + 1); }
    console.log([...all].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, c]) => `  ${String(c).padStart(6)}  ${k}`).join('\n'));
    const dir = fileURLToPath(new URL('../failures/', import.meta.url));
    mkdirSync(dir, { recursive: true });
    for (const [k, { n: c, example }] of kinds) {
      const file = `${dir}${example.seed.replace(/\W+/g, '-')}-${k.replace(/\W+/g, '-')}.json`;
      writeFileSync(file, JSON.stringify(example.record, null, 1));
      console.log(`  ${c} x ${k}. Shortest: seed ${example.seed}, after ${example.record.actions.length} actions\n    ${example.problems.slice(0, 6).join('\n    ').slice(0, 1500)}\n    ${file}`);
    }
  }
}

if (isMainThread) await main();
else worker();
