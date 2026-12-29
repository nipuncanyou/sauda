import { create } from 'zustand';
import type { CardId, GameEvent, PlayerAction, RoomView, StateView } from '@sauda/contracts';
import { beatDone, EMPTY_QUEUE, enqueue, settle, skip, type Queue } from '../scene/queue.js';
import { zoneKey, type SceneCard } from '../scene/types.js';
import { isBot } from '../stats/compute.js';
import { archive } from '../stats/store.js';
import { createRoom, forgetToken, joinRoom, remoteTable, RoomRefused, savedToken, saveToken } from '../table/remote.js';
import { localTable, type LocalOptions } from '../table/local.js';
import type { Table } from '../table/types.js';
import { nextStep, legalFor, type Flow } from './flow.js';
import { deviceId, markLearned, savedName, saveName } from './settings.js';
import { noteOf, ROOM_WHY, WHY } from './words.js';

export type Sheet = null | 'help' | 'cards' | 'rules' | 'settings' | 'log' | 'menu' | { seat: number; /** One set of theirs. */ set?: string | undefined };
export interface Drag { key: SceneCard['key']; x: number; y: number }

export interface Game {
  screen: 'landing' | 'stats' | 'room';
  table: Table | null;
  room: RoomView | null;
  view: StateView | null;
  log: GameEvent[];
  /** What the table showed when an event arrived, for the line about it. */
  notes: Record<number, string>;
  queue: Queue;
  linkUp: boolean;
  /** The seat was opened on another screen. It is played there until taken back. */
  elsewhere: boolean;
  /** The result screen is up. */
  ended: boolean;
  sheet: Sheet;
  /** Card being read. */
  lifted: CardId | null;
  flow: Flow | null;
  drag: Drag | null;
  /** A move is on its way. The card waits where it was put. */
  sent: { action: PlayerAction; at: Drag | null } | null;
  /** Cards chosen to pay with or to throw away. */
  picked: CardId[];
  notice: string | null;
  busy: boolean;
}

export const useGame = create<Game>(() => ({
  screen: 'landing', table: null, room: null, view: null, log: [], notes: {}, queue: EMPTY_QUEUE, linkUp: true, elsewhere: false, ended: false,
  sheet: null, lifted: null, flow: null, drag: null, sent: null, picked: [], notice: null, busy: false,
}));
const set = useGame.setState;
const get = useGame.getState;

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(text: string) {
  clearTimeout(noticeTimer);
  set({ notice: text });
  noticeTimer = setTimeout(() => set({ notice: null }), 3200);
}

let stopListening = () => {};
/** Goes up whenever you sit down or leave, so a slow answer cannot pull you away from what you did since. */
let moves = 0;
function sit(table: Table) {
  leaveTable();
  set({ screen: 'room', table, room: null, view: null, log: [], notes: {}, queue: EMPTY_QUEUE, ended: false, sheet: null, lifted: null, flow: null, sent: null, picked: [], notice: null, linkUp: true, elsewhere: false });
  stopListening = table.listen((e) => {
    switch (e.type) {
      case 'room': {
        const s = get();
        const back = e.room.status === 'lobby';
        set({ room: e.room, view: s.view && withPeople(s.view, e.room), ...(back ? { view: null, log: [], ended: false, queue: EMPTY_QUEUE } : {}) });
        break;
      }
      case 'link': set({ linkUp: e.up, ...(e.up ? { elsewhere: false } : {}) }); break;
      case 'roomError':
        set({ sent: null });
        if (e.code === 'openedElsewhere') { set({ elsewhere: true, sheet: null }); break; }
        if (['sessionExpired', 'roomNotFound', 'serverRestarting'].includes(e.code)) { if (get().room) forgetToken(get().room!.code); leaveTable(); set({ screen: 'landing' }); }
        notify(ROOM_WHY[e.code]);
        break;
      case 'reject': set({ sent: null }); notify(WHY[e.code]); break;
      case 'update': update(e.view, e.events); break;
    }
  });
}

/** Who sits where, by the room: a substitute may have taken a seat since the deal. */
function withPeople(view: StateView, room: RoomView | null): StateView {
  if (!room) return view;
  return { ...view, players: view.players.map((p) => { const m = room.members.find((x) => x.seat === p.seat); return m && m.name !== p.name ? { ...p, name: m.name } : p; }) };
}
/** An answer is held for a moment so nobody can tell who had to think. Until it lands the question stays put away. */
function stillHeld(sent: Game['sent'], before: StateView | null, after: StateView): boolean {
  const a = sent?.action;
  if (!a || (a.type !== 'accept' && a.type !== 'nahi') || !before?.pending || !after.pending) return false;
  const at = (v: StateView) => v.pending!.targets.find((t) => t.seat === (v.pending!.source === v.you ? a.against : v.you));
  const [x, y] = [at(before), at(after)];
  return before.pending.cards[0] === after.pending.cards[0] && x?.status === y?.status && x?.nahis === y?.nahis;
}

/** The table waits for you, though it may not be your turn. */
const mustAnswer = (v: StateView) => ['reaction', 'payment', 'discard'].includes(v.phase) && legalFor(v).length > 0;

function update(latest: StateView, events: GameEvent[]) {
  const s = get();
  const view = withPeople(latest, s.room);
  const fresh = events[0]?.type === 'dealt';
  const log = fresh ? events : [...s.log, ...events.filter((e) => e.seq > (s.log.at(-1)?.seq ?? -1))];
  // A long list is the past arriving at once. The table no longer looks as it did then.
  const notes = fresh ? {} : { ...s.notes };
  if (events.length < 8) for (const e of events) { const n = noteOf(e, view); if (n) notes[e.seq] = n; }
  // A hidden page shows nobody anything, so do not store up things to show.
  const base = s.view && !fresh ? s.queue : EMPTY_QUEUE;
  const queue = document.hidden ? settle(view, s.queue.nextId) : enqueue(base, view, events);
  const legal = legalFor(view);
  const inHand = (id: CardId | null) => id !== null && view.hand.includes(id);
  const flow = s.flow && nextStep(s.flow, legal, view).kind !== 'gone' ? s.flow : null;
  const me = view.pending?.targets.find((t) => t.seat === view.you);
  const paying = me?.status === 'paying';
  const same = s.view?.phase === view.phase || (paying && s.view?.pending?.targets.some((t) => t.seat === view.you && t.status === 'paying'));
  // Rules or a menu lying open must not hide a question with a clock on it, or the end of the game.
  const needed = (mustAnswer(view) && !(s.view && mustAnswer(s.view))) || (view.phase === 'over' && s.view?.phase !== 'over');
  const asked = view.pending && !s.view?.pending;
  const owned = new Set([...view.hand, ...view.players[view.you]!.bank, ...view.players[view.you]!.sets.flatMap((x) => [...x.cards, x.house, x.hotel])]);
  set({
    view, log, notes, queue, flow, sent: stillHeld(s.sent, s.view, view) ? s.sent : null,
    lifted: asked || !inHand(s.lifted) ? null : s.lifted,
    drag: s.drag && view.hand.includes(s.drag.key as CardId) ? s.drag : null, // time may have thrown it away in mid-air
    picked: same ? s.picked.filter((id) => owned.has(id)) : [],
    ...(needed || (asked && typeof s.sheet === 'object') ? { sheet: null } : {}),
    ...(fresh ? { ended: false, picked: [] } : {}),
  });
  // Also when the game ended while this page was gone. Keeping a game twice changes nothing.
  if (view.phase === 'over' && s.view?.phase !== 'over' && !s.table?.lesson) void keep();
}

async function keep() {
  const { table } = get();
  let game = null;
  // The room forgets the record in the end, so it is fetched at once and asked for again if the line is bad.
  for (let i = 0; i < 6 && !game && table && get().table === table; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, 800 * i));
    game = await table.finished();
  }
  if (!game || !table) return;
  const { you, players } = game;
  const alone = players.every((p, seat) => seat === you || isBot(p.key));
  await archive(game, table.practice || alone).catch(() => notify('This game could not be saved here.'));
}

/** Send a move. Showing what already happened never holds it up. */
export function play(action: PlayerAction, at: Drag | null = null) {
  set((s) => ({ sent: { action, at }, queue: skip(s.queue), flow: null, lifted: null, drag: null, sheet: typeof s.sheet === 'object' ? null : s.sheet }));
  get().table?.play(action);
}

/** Start or continue turning a card into a move. */
export function follow(flow: Flow, at: Drag | null = null) {
  const { view } = get();
  if (!view) return;
  const step = nextStep(flow, legalFor(view), view);
  if (step.kind === 'go') play(step.action, at);
  else if (step.kind === 'gone') set({ flow: null });
  else set((s) => ({ flow, drag: null, sheet: null, queue: skip(s.queue), lifted: flow.card && view.hand.includes(flow.card) ? flow.card : null }));
}
export const read = (id: CardId | null) => set((s) => ({ lifted: s.lifted === id ? null : id, flow: null, sheet: null }));
export const putDown = () => set({ lifted: null, flow: null, drag: null });
export const openSheet = (sheet: Sheet) => set({ sheet, lifted: null, flow: null });
export const showBeatDone = (id: number) => {
  set((s) => ({ queue: beatDone(s.queue, id) }));
};
export const toggle = (id: CardId, also: CardId[] = [], limit = Infinity) => set((s) => {
  if (s.picked.includes(id)) return { picked: s.picked.filter((x) => x !== id && !also.includes(x)) };
  const next = [...s.picked, id, ...also.filter((x) => !s.picked.includes(x))];
  return { picked: next.slice(-limit) };
});

export function practise(o: Omit<LocalOptions, 'playerId'>) {
  saveName(o.name);
  sit(localTable({ ...o, playerId: deviceId() }));
}

/** The tutorial. A seat at a real table is kept while you are away learning. */
export function learn() {
  markLearned();
  sit(localTable({ name: savedName() || 'You', playerId: deviceId(), bots: 1, lesson: true }));
}
export function endLesson() {
  leaveTable();
  const code = codeInAddress();
  if (!code || !resume(code)) set({ screen: 'landing' });
}
export const codeInAddress = (): string => (/^\/r\/([A-Za-z0-9]{6})\/?$/.exec(location.pathname)?.[1] ?? '').toUpperCase();

/** Create a table, or sit at one. Errors become a line of text the player can act on. */
export async function enter(name: string, code: string | null) {
  saveName(name);
  set({ busy: true, notice: null });
  const asked = moves;
  try {
    const seat = code ? await joinRoom(code, name, deviceId()) : await createRoom(name, deviceId());
    if (moves !== asked) return;
    saveToken(seat);
    history.replaceState(null, '', `/r/${seat.code}`);
    sit(remoteTable(seat.code, seat.token));
  } catch (e) {
    if (moves === asked) notify(ROOM_WHY[e instanceof RoomRefused ? e.code : 'offline']);
  } finally { set({ busy: false }); }
}
/** Back to the same seat after a reload. */
export function resume(code: string): boolean {
  const token = savedToken(code);
  if (!token) return false;
  sit(remoteTable(code, token));
  return true;
}
export function leaveTable() {
  moves++;
  stopListening();
  stopListening = () => {};
  get().table?.close();
  set({ table: null, room: null, view: null, log: [], queue: EMPTY_QUEUE, lifted: null, flow: null, drag: null, sent: null, sheet: null, ended: false, elsewhere: false });
}
export function goHome() {
  if (get().table?.lesson) return endLesson();
  get().table?.lobby({ type: 'leave' });
  leaveTable();
  history.replaceState(null, '', '/');
  set({ screen: 'landing' });
}
export { set as setGame, zoneKey };
