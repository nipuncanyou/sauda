import { monitorEventLoopDelay } from 'node:perf_hooks';
import { buildServer } from '../src/server.js';

// The real server, minus the per-address limits: every load client shares one address.
const server = await buildServer({ maxRoomsPerAddress: 1e9, limits: { create: 1e9, join: 1e9, record: 1e9, connect: 1e9 } });
process.send!({ port: await server.listen(0) });

const loop = monitorEventLoopDelay({ resolution: 5 });
let cpu = process.cpuUsage();
process.on('message', (word) => {
  if (word === 'start') {
    loop.enable();
    cpu = process.cpuUsage();
    return;
  }
  const used = process.cpuUsage(cpu);
  process.send!({
    loopP95: loop.percentile(95) / 1e6 - 5, loopMax: loop.max / 1e6, cpuSeconds: (used.user + used.system) / 1e6,
    memoryMB: Math.round(process.memoryUsage().rss / 1e6), rooms: server.rooms.size,
  });
  void server.stop().finally(() => process.exit(0));
});
