import { setTimeout as sleep } from 'node:timers/promises';
import { buildHttp } from './http.js';
import { defaults, type ServerOptions } from './options.js';
import { Rooms } from './rooms.js';
import { buildSockets } from './sockets.js';

export interface SaudaServer {
  /** Resolves to the port in use. */
  listen(port: number, host?: string): Promise<number>;
  /** Tells everyone, gives the message time to leave, then closes. */
  stop(graceMs?: number): Promise<void>;
  rooms: Rooms;
}

export async function buildServer(overrides: Partial<ServerOptions> = {}): Promise<SaudaServer> {
  const options = { ...defaults(), ...overrides };
  const rooms = new Rooms(options, (code, error) => app.log.error({ room: code, err: error }, 'room failed'));
  const app = await buildHttp(options, rooms);
  const io = buildSockets(app.server, options, rooms);
  return {
    rooms,
    async listen(port, host = '127.0.0.1') {
      await app.listen({ port, host });
      return (app.server.address() as { port: number }).port;
    },
    async stop(graceMs = 0) {
      rooms.shutdown();
      await sleep(graceMs);
      io.disconnectSockets(true);
      io.engine.close();
      await app.close();
    },
  };
}
