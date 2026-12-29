import { io } from 'socket.io-client';
import {
  SOCKET_EVENTS,
  RecordResponse,
  type ClientMessage, type JoinResponse, type LobbyAction, type PlayerAction, type RoomError, type RoomView, type ServerMessage, type StateView,
} from '@sauda/contracts';
import type { FinishedGame, Table, TableEvent } from './types.js';

export const API = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';

/** Thrown by joining. The code is one of the contract's, or `offline` when nothing answered. */
export class RoomRefused extends Error {
  constructor(readonly code: RoomError | 'offline') { super(code); }
}

async function post(path: string, body: unknown): Promise<JoinResponse> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new RoomRefused('offline'); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new RoomRefused(data?.code ?? 'offline');
  return data as JoinResponse;
}
export const createRoom = (name: string, playerId: string) => post('/api/rooms', { name, playerId });
export const joinRoom = (code: string, name: string, playerId: string) => post(`/api/rooms/${encodeURIComponent(code)}/join`, { name, playerId });

const tokenKey = (code: string) => `sauda.seat.${code}`;
export const savedToken = (code: string) => localStorage.getItem(tokenKey(code));
export const saveToken = ({ code, token }: JoinResponse) => localStorage.setItem(tokenKey(code), token);
export const forgetToken = (code: string) => localStorage.removeItem(tokenKey(code));
export const roomLink = (code: string) => `${location.origin}/r/${code}`;

/**
 * What a move was meant for: this turn and, for an answer, this very card. A move held up by a bad line
 * is only sent again while that still stands, or "let it happen" could land on a card never seen.
 */
export function meantFor(view: StateView | null, a: PlayerAction): string {
  if (!view) return '';
  const p = view.pending;
  if (!p || (a.type !== 'accept' && a.type !== 'nahi' && a.type !== 'pay')) return `${view.turn.number}`;
  const t = p.targets.find((x) => x.seat === (a.type !== 'pay' && p.source === view.you ? a.against : view.you));
  return `${view.turn.number} ${p.cards[0]} ${t?.status} ${t?.nahis}`;
}

/** The server's table. Socket.IO reconnects by itself; this resends what was never answered. */
export function remoteTable(code: string, token: string): Table {
  let listener: ((e: TableEvent) => void) | null = null;
  let lastSeq = -1;
  let gameNumber = 0;
  /** Newest view shown. Two views can share a seq, never a version. */
  let version = -1;
  let record: FinishedGame | null = null;
  let ahead = 0;
  // Counts up from the clock so a reloaded page never reuses a number.
  let clientSeq = Date.now();
  const waiting = new Map<number, { action: PlayerAction; meant: string }>();
  let seen: StateView | null = null;
  /** The line came back, and the table as it is now has not been seen yet. */
  let stale = false;
  let send: ((name: string, payload: unknown) => void) | null = null;
  let hangUp = () => {};
  let closed = false;
  /** The server said not to come back by ourselves. */
  let barred = false;
  let dial = () => {};
  const tell = (e: TableEvent) => listener?.(e);

  function connect() {
    const socket = io(API || location.origin, { auth: (give) => give({ token, lastSeq }), reconnectionDelay: 400, reconnectionDelayMax: 4000 });
    let tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const resend = () => { for (const [seq, { action, meant }] of waiting) if (meantFor(seen, action) !== meant) waiting.delete(seq); else socket.emit(SOCKET_EVENTS.intent, { type: 'intent', clientSeq: seq, action } satisfies ClientMessage); };
    dial = () => { clearTimeout(retry); barred = false; socket.connect(); };
    send = (name, payload) => { if (socket.connected) socket.emit(name, payload); };
    hangUp = () => { clearTimeout(retry); socket.disconnect(); };
    socket.on('connect', () => {
      stale = true;
      tell({ type: 'link', up: true });
    });
    socket.on('disconnect', (why) => {
      if (closed) return;
      tell({ type: 'link', up: false });
      // Socket.IO only comes back by itself when the line broke, not when the server hung up.
      if (why === 'io server disconnect' && !barred) retry = setTimeout(dial, Math.min(8000, 400 * 2 ** tries++));
    });
    socket.on('connect_error', () => tell({ type: 'link', up: false }));
    socket.on(SOCKET_EVENTS.room, (room: RoomView) => {
      if (room.gameNumber !== gameNumber) { gameNumber = room.gameNumber; lastSeq = -1; version = -1; record = null; seen = null; waiting.clear(); }
      tell({ type: 'room', room });
    });
    socket.on(SOCKET_EVENTS.roomError, ({ code: error }: { code: RoomError }) => {
      if (['openedElsewhere', 'sessionExpired', 'roomNotFound', 'serverRestarting'].includes(error)) barred = true;
      // The move was dropped, not refused. It goes again under the same number.
      if (error === 'tooManyRequests' && waiting.size) return void setTimeout(resend, 600);
      tell({ type: 'roomError', code: error });
    });
    socket.on(SOCKET_EVENTS.msg, (m: ServerMessage) => {
      if (m.type === 'ack') return void waiting.delete(m.clientSeq);
      if (m.type === 'reject') {
        waiting.delete(m.clientSeq);
        return tell({ type: 'reject', code: m.code });
      }
      ahead = m.now - Date.now();
      // A new deal starts its own count.
      if (m.events[0]?.type === 'dealt') { lastSeq = -1; version = -1; }
      if (m.stateView.version < version) return;
      version = m.stateView.version;
      tries = 0;
      const events = m.events.filter((e) => e.seq > lastSeq);
      lastSeq = Math.max(lastSeq, m.seq);
      seen = m.stateView;
      tell({ type: 'update', events, view: m.stateView });
      if (stale) { stale = false; resend(); }
    });
  }

  return {
    invite: roomLink(code),
    practice: false,
    now: () => Date.now() + ahead,
    listen(fn) {
      listener = fn;
      connect();
      return () => { listener = null; };
    },
    play(action) {
      const seq = ++clientSeq;
      waiting.set(seq, { action, meant: meantFor(seen, action) });
      send?.(SOCKET_EVENTS.intent, { type: 'intent', clientSeq: seq, action } satisfies ClientMessage);
    },
    lobby(action: LobbyAction) {
      send?.(SOCKET_EVENTS.lobby, action);
      if (action.type === 'leave') forgetToken(code);
    },
    async finished(): Promise<FinishedGame | null> {
      if (record) return record;
      const res = await fetch(`${API}/api/rooms/${code}/record`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
      if (!res?.ok) return null;
      const r = RecordResponse.safeParse(await res.json());
      if (!r.success || r.data.gameNumber !== gameNumber) return null;
      const { seat, pairs } = r.data;
      return record = { record: r.data.record, you: seat, players: [...pairs, { seat, name: '', key: 'me' }].sort((a, b) => a.seat - b.seat).map(({ key, name }) => ({ key, name })) };
    },
    playHere: () => dial(),
    close() { closed = true; listener = null; hangUp(); },
  };
}
