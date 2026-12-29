import { randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import type { PlayerAction, RoomView, ServerMessage, StateView } from '@sauda/contracts';
import { legalActions, stateFromView } from '@sauda/rules';

// argv: url, rooms, players per room, think time in ms, first room number
const [url, rooms, seats, think, first] = [process.argv[2]!, ...process.argv.slice(3).map(Number)] as [string, number, number, number, number];
const toAck: number[] = [];
const toUpdate: number[] = [];
const rejects: Record<string, number> = {};
let measuring = false;
let games = 0;
let errors = 0;
const pick = <T>(list: readonly T[]): T | undefined => list[list.length > 1 ? randomInt(list.length) : 0];

async function enter(path: string, name: string): Promise<{ code: string; token: string }> {
  const res = await fetch(url + path, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, playerId: `load-${first}-${path.length}-${name}-0123456789` }),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as { code: string; token: string };
}

function play(token: string, host: boolean): Socket {
  const socket = io(url, { transports: ['websocket'], forceNew: true, auth: { token, lastSeq: -1 } });
  let clientSeq = 0;
  let timer: NodeJS.Timeout | undefined;
  const sent = new Map<number, { at: number; action: PlayerAction }>();
  let waiting: { at: number; version: number } | null = null;

  const move = (view: StateView) => {
    const legal = legalActions(stateFromView(view), view.you).filter((a) => !['moveWild', 'moveBuildings', 'extend'].includes(a.type));
    const action = pick(legal.length > 1 ? legal.filter((a) => a.type !== 'endTurn') : legal);
    if (!action) return;
    const at = performance.now();
    sent.set(++clientSeq, { at, action });
    // A reaction may be held back on purpose, so only its ack is timed.
    waiting = action.type === 'accept' || action.type === 'nahi' ? null : { at, version: view.version };
    socket.emit('intent', { type: 'intent', clientSeq, action });
  };
  socket.on('msg', (message: ServerMessage) => {
    const now = performance.now();
    if (message.type !== 'update') {
      const asked = sent.get(message.clientSeq);
      sent.delete(message.clientSeq);
      if (asked && measuring) toAck.push(now - asked.at);
      if (message.type === 'reject') rejects[message.code] = (rejects[message.code] ?? 0) + 1;
      return;
    }
    const view = message.stateView;
    if (waiting && view.version > waiting.version) {
      if (measuring) toUpdate.push(now - waiting.at);
      waiting = null;
    }
    clearTimeout(timer);
    timer = setTimeout(() => move(view), think * (0.5 + randomInt(1000) / 1000));
  });
  socket.on('room', (room: RoomView) => {
    if (!host) return;
    if (room.status === 'lobby' && room.members.length === seats && room.members.every((m) => m.host || m.ready)) socket.emit('lobby', { type: 'start' });
    if (room.status === 'finished') {
      games += 1;
      setTimeout(() => socket.emit('lobby', { type: 'rematch' }), 500);
    }
  });
  socket.on('roomError', () => { errors += 1; });
  if (!host) socket.once('room', () => socket.emit('lobby', { type: 'ready', ready: true }));
  return socket;
}

const sockets: Socket[] = [];
for (let r = 0; r < rooms; r++) {
  const { code, token } = await enter('/api/rooms', `P${first + r}-0`);
  sockets.push(play(token, true));
  for (let i = 1; i < seats; i++) sockets.push(play((await enter(`/api/rooms/${code}/join`, `P${first + r}-${i}`)).token, false));
  await sleep(10);
}
process.send!('ready');
process.on('message', (word) => {
  if (word === 'start') measuring = true;
  else {
    const connected = sockets.filter((s) => s.connected).length;
    process.send!({ toAck, toUpdate, rejects, games, errors, connected }, () => process.exit(0));
  }
});
