import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { loadavg } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/** pnpm load [rooms] [players per room] [seconds] [think ms] */
const [rooms = 200, seats = 4, seconds = 30, think = 1000] = process.argv.slice(2).map(Number);
const WORKERS = 4;
interface Result { toAck: number[]; toUpdate: number[]; rejects: Record<string, number>; games: number; errors: number; connected: number }

const start = (file: string, args: string[] = []) => fork(fileURLToPath(new URL(file, import.meta.url)), args, { execArgv: ['--import', 'tsx'] });
const next = async <T>(child: ChildProcess): Promise<T> => (await once(child, 'message'))[0] as T;
const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? NaN;
function line(name: string, values: number[]): void {
  values.sort((a, b) => a - b);
  console.log(`${name}: n ${values.length}, p50 ${percentile(values, 0.5).toFixed(1)} ms, p95 ${percentile(values, 0.95).toFixed(1)} ms, p99 ${percentile(values, 0.99).toFixed(1)} ms, max ${(values.at(-1) ?? NaN).toFixed(1)} ms`);
}

const server = start('./server.ts');
const { port } = await next<{ port: number }>(server);
const share = Array.from({ length: WORKERS }, (_, i) => Math.floor((rooms * (i + 1)) / WORKERS) - Math.floor((rooms * i) / WORKERS));
const workers = share.map((n, i) => start('./players.ts', [`http://127.0.0.1:${port}`, String(n), String(seats), String(think), String(i * 1000)]));
await Promise.all(workers.map((w) => next(w)));
await sleep(3000);
const before = loadavg()[0]!;
for (const child of [server, ...workers]) child.send('start');
await sleep(seconds * 1000);

const results = await Promise.all(workers.map((w) => { w.send('stop'); return next<Result>(w); }));
server.send('stop');
const host = await next<{ loopP95: number; loopMax: number; cpuSeconds: number; memoryMB: number; rooms: number }>(server);

const sum = (f: (r: Result) => number) => results.reduce((n, r) => n + f(r), 0);
const acks = results.flatMap((r) => r.toAck);
console.log(`${host.rooms} rooms, ${sum((r) => r.connected)} sockets, ${seconds} s, ${(acks.length / seconds).toFixed(0)} intents/s, ${sum((r) => r.games)} games finished`);
line('intent to ack', acks);
line('intent to update', results.flatMap((r) => r.toUpdate));
console.log(`server: event loop delay p95 ${host.loopP95.toFixed(1)} ms, max ${host.loopMax.toFixed(1)} ms, cpu ${((host.cpuSeconds / seconds) * 100).toFixed(0)}% of one core, ${host.memoryMB} MB`);
console.log(`rejects ${JSON.stringify(results.map((r) => r.rejects))}, roomErrors ${sum((r) => r.errors)}`);
console.log(`machine load average ${before.toFixed(1)} at the start, ${loadavg()[0]!.toFixed(1)} at the end`);
