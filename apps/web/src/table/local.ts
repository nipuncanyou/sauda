import {
  DEFAULT_RULES, settleRules,
  type Action, type GameEvent, type GameRecord, type GameState, type LobbyAction, type PlayerAction, type RoomSettings, type RoomView,
} from '@sauda/contracts';
import { applyAction, createGame, countsFrom, decide, Dice, eventsFor, nextDeadline, stateFromView, stateHash, viewFor } from '@sauda/rules';
import { rulesIn, STANDARD } from '../game/modes.js';
import { randomId, randomSeed } from './rng.js';
import { dealLesson, lessonAllows, lessonBot } from './lesson.js';
import type { FinishedGame, Table, TableEvent } from './types.js';

const BOT_NAMES = ['Meher', 'Kabir', 'Tara', 'Farhan', 'Zoya'] as const;
const botId = (name: string) => `bot-${name.toLowerCase()}-000000000000`.slice(0, 20);

export interface LocalOptions {
  name: string;
  playerId: string;
  bots: number;
  /** Fixes the shuffle and the bots, for tests and for sharing a hand. */
  seed?: string;
  /** 1 is human speed. Lower is faster. */
  pace?: number;
  settings?: Partial<RoomSettings>;
  lesson?: boolean;
}

/** The whole game in this browser. The clock stops while the tab is hidden. */
export function localTable(o: LocalOptions): Table {
  const pace = o.pace ?? 1;
  let people = [{ id: o.playerId, name: o.name }];
  const addBot = () => { const name = BOT_NAMES.find((b) => !people.some((p) => p.name === b))!; people = [...people, { id: botId(name), name }]; };
  for (let i = 0; i < o.bots; i++) addBot();
  const dice = new Dice(o.seed ? [...o.seed].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7) : randomSeed());
  let settings: RoomSettings = { ...STANDARD, ...o.settings };
  let status: RoomView['status'] = 'lobby';
  let gameNumber = 0;
  let state: GameState | null = null;
  let record: GameRecord | null = null;
  let listener: ((e: TableEvent) => void) | null = null;

  let lost = 0;
  let hiddenAt: number | null = null;
  const now = () => (hiddenAt ?? Date.now()) - lost;
  const seen = () => {
    if (document.hidden) { hiddenAt ??= Date.now(); stop(); } else if (hiddenAt !== null) { lost += Date.now() - hiddenAt; hiddenAt = null; schedule(); }
  };

  const seatOf = (id: string) => state!.players.findIndex((p) => p.id === id);
  const you = () => seatOf(o.playerId);
  const room = (): RoomView => ({
    code: 'SAUDA2', status, settings, gameNumber,
    members: people.map((p, index) => ({
      index, name: p.name, ready: true, connected: true, host: index === 0, you: index === 0, bot: index > 0, seat: state ? seatOf(p.id) : null,
    })),
  });
  const tell = (e: TableEvent) => listener?.(e);
  const update = (events: readonly GameEvent[]) => {
    const view = viewFor(state!, you());
    // Nobody is hurried while learning.
    if (o.lesson) { view.turn.deadline = null; view.pending?.targets.forEach((t) => { t.deadline = null; }); }
    tell({ type: 'update', events: eventsFor(events, you(), state!.config), view });
  };

  let timers: ReturnType<typeof setTimeout>[] = [];
  const stop = () => { timers.forEach(clearTimeout); timers = []; };

  function start() {
    gameNumber++;
    const seed = o.seed ? `${o.seed}${gameNumber > 1 ? `-${gameNumber}` : ''}` : randomId(16);
    const at = now();
    const config = settleRules({ ...DEFAULT_RULES, ...rulesIn(settings) });
    state = createGame({ seed, players: people, config, now: at });
    if (o.lesson) {
      // You always go first here.
      for (let i = 0; you() !== 0; i++) state = createGame({ seed: `${seed}${i}`, players: people, config, now: at });
      state = dealLesson(state, 0);
    }
    record = { seed, startedAt: at, config, players: people, actions: [], finalHash: '' };
    status = 'playing';
    tell({ type: 'room', room: room() });
    update(o.lesson ? [] : state.log);
    schedule(2600);
  }

  function apply(action: Action): boolean {
    const at = now();
    const r = applyAction(state!, action, { now: at });
    if (!r.ok) {
      if ('seat' in action && action.seat === you()) tell({ type: 'reject', code: r.code });
      return false;
    }
    record!.actions.push({ at, action });
    state = r.state;
    if (state.phase === 'over') {
      record!.finalHash = stateHash(state);
      status = 'finished';
    }
    update(r.events);
    if (status === 'finished') tell({ type: 'room', room: room() });
    schedule(r.events.length > 3 ? 900 : 300);
    return true;
  }

  /** Everyone the table waits on gets a timer. Every step clears them all and starts again. */
  function schedule(extra = 0) {
    stop();
    if (!state || !listener || status !== 'playing' || hiddenAt !== null) return;
    const due = nextDeadline(state);
    if (due !== null && !o.lesson) timers.push(setTimeout(() => apply({ type: 'timeout' }), Math.max(0, due - now()) + 20));
    for (const p of state.players) {
      if (p.seat === you()) continue;
      // Bots see what a player in that seat would see, no more.
      const view = viewFor(state, p.seat);
      const seen = stateFromView(view);
      const action = o.lesson ? lessonBot(seen, p.seat) : decide(seen, p.seat, dice, countsFrom(view));
      if (!action) continue;
      const think = action.type === 'draw' ? 900 : action.type === 'endTurn' ? 1200 : state.pending ? 1500 + dice.next() * 1500 : 2000 + dice.next() * 1000;
      timers.push(setTimeout(() => apply(action), (think + extra) * pace));
    }
  }

  return {
    invite: null,
    practice: true,
    ...(o.lesson ? { lesson: true as const } : {}),
    now,
    listen(fn) {
      listener = fn;
      document.addEventListener('visibilitychange', seen);
      tell({ type: 'room', room: room() });
      if (state) { update(state.log); schedule(); } else if (o.lesson) start();
      return () => { listener = null; stop(); document.removeEventListener('visibilitychange', seen); };
    },
    play: (action: PlayerAction) => {
      if (!state || status !== 'playing') return;
      if (o.lesson && !lessonAllows(viewFor(state, you()), action)) return tell({ type: 'reject', code: 'wrongPhase' });
      apply({ ...action, seat: you() });
    },
    lobby(a: LobbyAction) {
      if (a.type === 'start' || a.type === 'rematch') return start();
      if (a.type === 'addBot' && status === 'lobby' && people.length < 5) addBot();
      if (a.type === 'removeBot' && status === 'lobby' && a.index > 0) people = people.filter((_, i) => i !== a.index);
      if (a.type === 'settings') settings = { ...settings, ...a.settings };
      if (a.type === 'backToLobby') { stop(); status = 'lobby'; state = null; }
      tell({ type: 'room', room: room() });
    },
    async finished(): Promise<FinishedGame | null> {
      if (o.lesson || status !== 'finished' || !state || !record) return null;
      return { record, you: you(), players: state.players.map((p) => ({ key: p.id === o.playerId ? p.id : `bot:${p.name.toLowerCase()}`, name: p.name })) };
    },
    playHere() {},
    close() { stop(); listener = null; document.removeEventListener('visibilitychange', seen); },
  };
}
