import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  CARDS, ClientMessage, LobbyAction, SOCKET_EVENTS,
  type PlayerAction, type RejectCode, type RoomError, type RoomView, type ServerMessage,
} from '@sauda/contracts';
import { addressOf, MAX_BYTES } from './http.js';
import { RateLimit, SlidingLimit } from './limits.js';
import type { ServerOptions } from './options.js';
import type { Link } from './room.js';
import type { Rooms } from './rooms.js';

/**
 * Refusals that no honest client can earn: it names cards and seats that its own view rules
 * out, and no timeout or crossing message can cause them. The rest are races, or choices
 * such as an underpayment, which a client may leave to the server to explain.
 */
const FORBIDDEN: ReadonlySet<RejectCode> = new Set<RejectCode>([
  'cardNotInHand', 'cardNotYours', 'wrongCard', 'notBankable', 'illegalGroup', 'illegalTarget',
  'duplicateCard', 'cardHasNoValue', 'setNotFound',
]);

/** A payment out of a very large bank, with three decks, is the one honest message over 4 KB. */
const MAX_PAY_BYTES = 8192;
const tooLong = (payload: unknown, max: number) => Buffer.byteLength(JSON.stringify(payload) ?? '') > max;

/** The schema takes any short string for a card. The engine is never shown one that does not exist. */
function realCards(action: PlayerAction): boolean {
  const { card, take, give, cards = [], doubles = [] } = action as { card?: string; take?: string; give?: string; cards?: string[]; doubles?: string[] };
  return [card, take, give, ...cards, ...doubles].every((id) => id === undefined || Object.hasOwn(CARDS, id));
}

interface ToClient {
  msg: (message: ServerMessage) => void;
  room: (view: RoomView) => void;
  roomError: (error: { code: RoomError }) => void;
}
type Io = Server<Record<string, (payload: unknown) => void>, ToClient>;
type Client = Socket<Record<string, (payload: unknown) => void>, ToClient>;

export function buildSockets(http: HttpServer, options: ServerOptions, rooms: Rooms): Io {
  const connects = new RateLimit(options.limits.connect, 60_000);
  const io: Io = new Server(http, {
    serveClient: false,
    maxHttpBufferSize: MAX_PAY_BYTES,
    // A phone that vanished is noticed within 18 seconds instead of 45.
    pingInterval: 10_000,
    pingTimeout: 8_000,
    connectTimeout: 10_000,
    // Asked only for new connections, so every one it hears of counts.
    allowRequest: (req, done) => done(null, connects.allow(addressOf(req, options))),
  });
  io.on('connection', (socket) => connect(socket, options, rooms));
  return io;
}

function connect(socket: Client, options: ServerOptions, rooms: Rooms): void {
  const link: Link = {
    msg: (message) => socket.emit(SOCKET_EVENTS.msg, message),
    room: (view) => socket.emit(SOCKET_EVENTS.room, view),
    error: (code) => socket.emit(SOCKET_EVENTS.roomError, { code }),
    close: () => socket.disconnect(true),
  };
  const auth = socket.handshake.auth as { token?: unknown; lastSeq?: unknown };
  const found = rooms.find(auth.token);
  if ('error' in found) {
    link.error(found.error);
    link.close();
    return;
  }
  const { room, member } = found;
  const guard = (work: () => void) => {
    try { work(); } catch (error) { room.fail(error); }
  };

  const limit = new SlidingLimit(options.intentsPerSecond, 1000);
  /** Each resume sends a whole view back. */
  const resumes = new SlidingLimit(5, 5000);
  let toldAt = -Infinity;
  let ignored = 0;
  let strikes = 0;
  const strike = () => {
    strikes += 1;
    if (strikes >= options.strikes) link.close();
  };
  const receive = (handle: (payload: unknown) => void) => (payload: unknown) => {
    // Messages already queued when a socket is replaced or closed must not be acted on.
    if (member.link !== link) return;
    const now = performance.now();
    if (!limit.allow(now)) {
      if (now - toldAt >= 1000) {
        toldAt = now;
        link.error('tooManyRequests');
      }
      ignored += 1;
      if (ignored >= options.intentsPerSecond * 50) link.close(); // not a slip but a flood
      return;
    }
    guard(() => handle(payload));
  };

  socket.on(SOCKET_EVENTS.intent, receive((payload) => {
    const message = ClientMessage.safeParse(payload);
    const action = message.data?.type === 'intent' ? message.data.action : null;
    if (!message.success || (action && !realCards(action)) || (action?.type !== 'pay' && tooLong(payload, MAX_BYTES))) {
      link.error('badRequest');
      return strike();
    }
    if (message.data.type === 'resume') {
      if (!resumes.allow(performance.now())) return link.error('tooManyRequests');
      const again = rooms.find(message.data.token);
      if ('error' in again || again.member !== member) return link.error('error' in again ? again.error : 'sessionExpired');
      return room.sync(member, message.data.lastSeq);
    }
    const refused = room.intent(member, message.data.clientSeq, message.data.action);
    if (refused && FORBIDDEN.has(refused)) strike();
  }));

  socket.on(SOCKET_EVENTS.lobby, receive((payload) => {
    const action = LobbyAction.safeParse(payload);
    if (!action.success || tooLong(payload, MAX_BYTES)) {
      link.error('badRequest');
      return strike();
    }
    const error = room.lobby(member, action.data);
    if (error) link.error(error);
  }));

  socket.on('disconnect', () => guard(() => room.detach(member, link)));

  const { lastSeq } = auth;
  guard(() => room.attach(member, link, Number.isInteger(lastSeq) ? Math.max(-1, lastSeq as number) : -1));
}
