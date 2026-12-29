import { io, type Socket } from 'socket.io-client';
import {
  RoomView, ServerMessage,
  type JoinResponse, type LobbyAction, type PlayerAction, type RoomSettings, type StateView,
} from '@sauda/contracts';
import { legalActions, stateFromView } from '@sauda/rules';
import type { RecordResponse } from '@sauda/contracts';
import type { ServerOptions } from '../src/options.js';
import { buildServer, type SaudaServer } from '../src/server.js';

type Update = Extract<ServerMessage, { type: 'update' }>;
export type Reply = Extract<ServerMessage, { type: 'ack' | 'reject' }>;

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
export async function until(what: string, test: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end) throw new Error(`gave up waiting: ${what}`);
    await sleep(2);
  }
}

/** A small seeded generator, so a failing game can be played again. */
export const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

const running: SaudaServer[] = [];
export async function serve(options: Partial<ServerOptions> = {}): Promise<{ server: SaudaServer; url: string }> {
  const server = await buildServer({ limits: { create: 1e6, join: 1e6, record: 1e6, connect: 1e6 }, ...options });
  running.push(server);
  return { server, url: `http://127.0.0.1:${await server.listen(0)}` };
}
export async function stopAll(): Promise<void> {
  await Promise.all(running.splice(0).map((s) => s.stop()));
}

export const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Plays by its own view only, like a browser would. */
export class Client {
  socket!: Socket;
  code = '';
  token = '';
  room: RoomView | null = null;
  view: StateView | null = null;
  lastSeq = -1;
  /** Everything received, as text, with its arrival time. */
  heard: { event: string; text: string; at: number }[] = [];
  updates: (Update & { at: number })[] = [];
  replies: (Reply & { at: number })[] = [];
  errors: string[] = [];
  closed: string[] = [];
  private clientSeq = 0;

  constructor(readonly url: string, readonly name: string, readonly playerId = `device-of-${name}-0123456789`) {}

  async enter(code?: string): Promise<this> {
    const res = await post(`${this.url}/api/rooms${code ? `/${code}/join` : ''}`, { name: this.name, playerId: this.playerId });
    if (!res.ok) throw new Error(((await res.json()) as { code: string }).code);
    Object.assign(this, (await res.json()) as JoinResponse);
    return this;
  }

  async connect(lastSeq = this.lastSeq): Promise<this> {
    const errors = this.errors.length;
    const rooms = this.heard.length;
    const socket = io(this.url, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { token: this.token, lastSeq } });
    this.socket = socket;
    socket.onAny((event: string, payload: unknown) => {
      this.heard.push({ event, text: JSON.stringify(payload), at: Date.now() });
    });
    socket.on('room', (view: unknown) => { this.room = RoomView.parse(view); });
    socket.on('roomError', ({ code: error }: { code: string }) => { this.errors.push(error); });
    socket.on('disconnect', (why) => { this.closed.push(why); });
    socket.on('msg', (raw: unknown) => {
      const message = ServerMessage.parse(raw);
      const at = Date.now();
      if (message.type !== 'update') return void this.replies.push({ ...message, at });
      this.view = message.stateView;
      this.lastSeq = message.seq;
      this.updates.push({ ...message, at });
      this.onUpdate?.();
    });
    await until(`${this.name} to connect`, () => this.heard.length > rooms || this.errors.length > errors);
    return this;
  }
  onUpdate: (() => void) | null = null;

  lobby(action: LobbyAction): void { this.socket.emit('lobby', action); }
  send(action: PlayerAction, clientSeq = ++this.clientSeq): number {
    this.socket.emit('intent', { type: 'intent', clientSeq, action });
    return clientSeq;
  }
  async ask(action: PlayerAction, clientSeq?: number): Promise<Reply & { at: number }> {
    const from = this.replies.length;
    this.send(action, clientSeq);
    await until(`a reply to ${this.name}`, () => this.replies.length > from);
    return this.replies[from]!;
  }

  legal(): PlayerAction[] {
    return this.view ? legalActions(stateFromView(this.view), this.view.you) : [];
  }

  async fetchRecord(): Promise<RecordResponse> {
    const res = await fetch(`${this.url}/api/rooms/${this.code}/record`, { headers: { authorization: `Bearer ${this.token}` } });
    if (!res.ok) throw new Error(`record: ${res.status}`);
    return (await res.json()) as RecordResponse;
  }
}

/** Mostly sensible: builds sets, charges, and does not shuffle wilds about for ever. */
export function choose(client: Client, roll: () => number): PlayerAction | null {
  const legal = client.legal().filter((a) => !['moveWild', 'moveBuildings', 'extend'].includes(a.type));
  const moves = legal.length > 1 ? legal.filter((a) => a.type !== 'endTurn') : legal;
  const eager = moves.filter((a) => ['kabza', 'layProperty', 'chalo', 'build'].includes(a.type));
  const from = eager.length > 0 && roll() < 0.7 ? eager : moves;
  return from[Math.floor(roll() * from.length)] ?? null;
}

/** Answers every question as it comes. Returns a function that stops it. */
export function autoplay(client: Client, roll: () => number, before?: (action: PlayerAction) => boolean): () => void {
  let asked = '';
  const answered = new Set<string>();
  client.onUpdate = () => {
    const { pending, turn, version, you } = client.view!;
    for (let i = 0; i < 5; i++) {
      const action = choose(client, roll);
      if (!action) return;
      const facing = 'against' in action ? pending!.targets.find((t) => t.seat === (you === pending!.source ? action.against : you))! : null;
      // An answer may be held back, so the window can still look open after it was given.
      const key = facing ? `${turn.number}/${pending!.cards.join()}/${turn.playsUsed}/${facing.seat}/${facing.nahis}/${facing.status}`
        : action.type === 'pay' ? `pay/${turn.number}/${turn.playsUsed}` : `v${version}`;
      if (key === asked || answered.has(key)) continue;
      if (before && !before(action)) return;
      asked = key;
      if (facing || action.type === 'pay') answered.add(key);
      client.send(action);
      if (!facing) return;
    }
  };
  if (client.view) client.onUpdate();
  return () => { client.onUpdate = null; };
}

/** A room with everyone connected and ready. The first client is the host. */
export async function table(url: string, names: string[]): Promise<Client[]> {
  const clients = names.map((name) => new Client(url, name));
  await clients[0]!.enter();
  for (const c of clients.slice(1)) await c.enter(clients[0]!.code);
  for (const c of clients) await c.connect();
  return clients;
}
export async function begin(clients: Client[], settings: Partial<RoomSettings> = {}): Promise<void> {
  // A changed setting clears every ready, so wait for it to land before anyone says ready.
  const heard = clients[0]!.heard.length;
  clients[0]!.lobby({ type: 'settings', settings });
  await until('the settings', () => clients[0]!.heard.length > heard);
  for (const c of clients.slice(1)) c.lobby({ type: 'ready', ready: true });
  await until('all ready', () => clients[0]!.room!.members.filter((m) => m.ready).length === clients.length - 1);
  clients[0]!.lobby({ type: 'start' });
  await until('the deal', () => clients.every((c) => c.view !== null));
}
export const bySeat = (clients: Client[]) => clients.toSorted((a, b) => a.view!.you - b.view!.you);
