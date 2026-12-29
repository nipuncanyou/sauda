import type { IncomingMessage } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { RoomCode, type RecordResponse, type RoomError } from '@sauda/contracts';
import { RateLimit } from './limits.js';
import { parseJoin } from './names.js';
import type { ServerOptions } from './options.js';
import type { Rooms } from './rooms.js';

/** For every message but one, see sockets.ts. */
export const MAX_BYTES = 4096;

const STATUS: Record<RoomError, number> = {
  badRequest: 400, sessionExpired: 401, openedElsewhere: 409, notHost: 403, roomNotFound: 404, roomFull: 409, gameRunning: 409,
  nameTaken: 409, roomLocked: 403, notReady: 409, tooFewPlayers: 409, tooManyRequests: 429, serverRestarting: 503,
};

/** The caller's address. The header is trusted only where the host is known to set it itself. */
export function addressOf(req: IncomingMessage, options: ServerOptions): string {
  const header = options.trustedIpHeader ? req.headers[options.trustedIpHeader] : undefined;
  return network((Array.isArray(header) ? header[0] : header) || req.socket.remoteAddress || 'unknown');
}

/** One home or phone holds a whole IPv6 /64, so that is what counts as one address. */
export function network(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [head = '', tail] = address.toLowerCase().split('::');
  const front = head.split(':').filter(Boolean);
  const back = tail?.split(':').filter(Boolean) ?? [];
  const all = tail === undefined ? front : [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back];
  return `${all.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

function policy(host: string | undefined): string {
  // Older Safari does not read 'self' as covering the socket.
  const sockets = host && /^[\w.-]+(:\d+)?$/.test(host) ? ` ws://${host} wss://${host}` : '';
  return [
    "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "style-src 'self'",
    "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self' blob:", `connect-src 'self' blob:${sockets}`,
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
}

const refuse = (reply: FastifyReply, code: RoomError) => reply.code(STATUS[code]).send({ code });

export async function buildHttp(options: ServerOptions, rooms: Rooms): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger && { level: 'info' },
    logController: new LogController({ disableRequestLogging: true }), bodyLimit: MAX_BYTES, forceCloseConnections: true,
  });

  app.addHook('onRequest', async (req, reply) => {
    reply.headers({
      'content-security-policy': policy(req.headers.host),
      'x-content-type-options': 'nosniff',
      // The room code is in the link.
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'strict-transport-security': 'max-age=31536000',
    });
    if (req.url.startsWith('/api/') || req.url === '/health') reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((error: { statusCode?: number }, req, reply) => {
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ code: 'badRequest' satisfies RoomError });
    req.log.error(error);
    return reply.code(500).send({ code: 'badRequest' satisfies RoomError });
  });

  app.get('/health', async () => ({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));

  const { limits } = options;
  const perMinute = { create: new RateLimit(limits.create, 60_000), join: new RateLimit(limits.join, 60_000), record: new RateLimit(limits.record, 60_000) };
  const limited = (kind: keyof typeof perMinute, req: FastifyRequest) => !perMinute[kind].allow(addressOf(req.raw, options));

  app.post('/api/rooms', async (req, reply) => {
    if (limited('create', req)) return refuse(reply, 'tooManyRequests');
    const who = parseJoin(req.body);
    if (!who) return refuse(reply, 'badRequest');
    const made = rooms.create(who, addressOf(req.raw, options));
    return 'error' in made ? refuse(reply, made.error) : reply.code(201).send(made);
  });

  app.post<{ Params: { code: string } }>('/api/rooms/:code/join', async (req, reply) => {
    if (limited('join', req)) return refuse(reply, 'tooManyRequests');
    const code = RoomCode.safeParse(req.params.code.toUpperCase());
    if (!code.success) return refuse(reply, 'roomNotFound');
    const who = parseJoin(req.body);
    if (!who) return refuse(reply, 'badRequest');
    const joined = rooms.join(code.data, who);
    return 'error' in joined ? refuse(reply, joined.error) : joined;
  });

  app.get<{ Params: { code: string } }>('/api/rooms/:code/record', async (req, reply) => {
    if (limited('record', req)) return refuse(reply, 'tooManyRequests');
    const found = rooms.find(req.headers.authorization?.replace(/^Bearer /i, ''));
    if ('error' in found) return refuse(reply, found.error);
    const { room, member } = found;
    if (room.code !== req.params.code.toUpperCase()) return refuse(reply, 'sessionExpired');
    if (!room.finished) return refuse(reply, 'gameRunning');
    const { gameNumber, record, seats } = room.finished;
    const mine = seats.find((s) => s.playerId === member.playerId);
    if (!mine) return refuse(reply, 'roomNotFound');
    return {
      gameNumber, record: record(), seat: mine.seat,
      // The client looks players up by seat, so a bot is listed, under a key no person can have: real ones hold no colon.
      pairs: seats.filter((s) => s !== mine).map(({ playerId, name, seat, bot }) => ({
        seat, name, key: bot ? `bot:${name.toLowerCase()}` : rooms.sessions.pairKey(mine.playerId, playerId),
      })),
    } satisfies RecordResponse;
  });

  const root = options.webRoot;
  const built = root !== null && existsSync(join(root, 'index.html'));
  if (built) {
    await app.register(fastifyStatic, {
      root, index: 'index.html', preCompressed: true, cacheControl: false,
      setHeaders: (reply, path) => {
        // Vite puts a content hash in every name under assets/. Anything else can change in place.
        const age = /[\\/]assets[\\/]/.test(path.slice(root.length)) ? 'public, max-age=31536000, immutable'
          : /\.(html|webmanifest)(\.(br|gz))?$|[\\/]sw\.js/.test(path) ? 'no-cache'
          : 'public, max-age=3600';
        reply.header('cache-control', age);
      },
    });
  }
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0]!;
    if (req.method !== 'GET' || path.startsWith('/api/')) return reply.code(404).send({ code: 'badRequest' satisfies RoomError });
    if (/\.\w+$/.test(path)) return reply.code(404).type('text/plain').send('Not found');
    if (built) return reply.sendFile('index.html');
    return reply.code(503).type('text/plain').send('The client has not been built.');
  });
  return app;
}
