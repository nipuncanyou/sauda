import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MODES, RecordResponse, type GameState, type PlayerAction, type RoomSettings } from '@sauda/contracts';
import { applyAction, checkInvariants, createGame, legalActions, stateFromView, type decide as Decide } from '@sauda/rules';
import type { Room } from '../src/room.js';
import { type FakeLink, MINUTE, setup } from './fake.js';

/** What the bots' brain was shown, and a way to break it. */
const brain = vi.hoisted(() => ({ saw: [] as { state: GameState; seat: number }[], broken: null as null | (() => PlayerAction | null) }));
vi.mock('@sauda/rules', async (original) => {
  const rules = await original<typeof import('@sauda/rules')>();
  const spy: typeof Decide = (state, seat, dice, counts) => {
    brain.saw.push({ state, seat });
    return brain.broken ? brain.broken() : rules.decide(state, seat, dice, counts);
  };
  return { ...rules, decide: spy };
});

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  brain.saw = [];
  brain.broken = null;
});
afterEach(() => { vi.useRealTimers(); });

type Table = ReturnType<typeof setup>;
const names = (link: FakeLink) => link.last.members.map((m) => m.name);

function withBots(count: number, settings: Partial<RoomSettings> = {}, seed = 'bots', people = ['Asha']): Table {
  const t = setup(people, { newSeed: () => seed, newBotSeed: () => 7 });
  t.room.lobby(t.members[0]!, { type: 'settings', settings });
  for (let i = 0; i < count; i++) expect(t.room.lobby(t.members[0]!, { type: 'addBot' })).toBeNull();
  return t;
}

/** The person answers within a second or so, by what they can see. */
function person(t: Table, at = 0) {
  let clientSeq = 0;
  return () => {
    const link = t.members[at]!.link as FakeLink | null;
    if (!link || link.last.status !== 'playing') return;
    const { view } = link;
    const legal = legalActions(stateFromView(view), view.you).filter((a) => !['moveWild', 'moveBuildings', 'extend'].includes(a.type));
    const action = legal.find((a) => ['kabza', 'layProperty', 'chalo', 'build'].includes(a.type)) ?? legal.find((a) => a.type !== 'endTurn') ?? legal[0];
    if (action) t.room.intent(t.members[at]!, ++clientSeq, action);
  };
}
function playOut(t: Table): void {
  const act = person(t);
  for (let i = 0; i < 20_000 && t.links[0]!.last.status === 'playing'; i++) {
    vi.advanceTimersByTime(1000);
    act();
  }
  expect(t.links[0]!.last.status).toBe('finished');
}

function replayed(room: Room): GameState[] {
  const record = room.finished!.record();
  const states = [createGame({ seed: record.seed, players: record.players, config: record.config, now: record.startedAt })];
  for (const { at, action } of record.actions) {
    const next = applyAction(states.at(-1)!, action, { now: at });
    if (!next.ok) throw new Error(next.code);
    states.push(next.state);
  }
  return states;
}

const waiting = ({ pending, turn, phase }: GameState, seat: number): string | null => {
  if (phase === 'over') return null;
  if (!pending) return turn.seat === seat ? 'move' : null;
  const mine = pending.targets.filter((t) => (t.status === 'countered' ? pending.source : t.seat) === seat && ['deciding', 'countered', 'paying'].includes(t.status));
  return mine.length === 0 ? null : mine[0]!.status === 'paying' ? 'pay' : 'answer';
};

test.each(MODES)('one person and four bots play $id to the end, at a pace people can follow', ({ id, rules }) => {
  const t = withBots(4, structuredClone(rules) as Partial<RoomSettings>, `bots-${id}`);
  t.start();
  playOut(t);

  const states = replayed(t.room);
  expect(checkInvariants(states.at(-1)!)).toEqual([]);
  expect(states.at(-1)!.winner).not.toBeNull();
  expect(states.at(-1)!.players.map((p) => p.timeouts)).toEqual([0, 0, 0, 0, 0]);

  // Pace, worked out from the record: how long each bot had been waited on when it acted.
  const human = t.members[0]!.seat;
  const since = new Map([[0, { what: 'move', at: states[0]!.turn.startedAt }]]);
  const took = { move: [] as number[], answer: [] as number[], pay: [] as number[] };
  t.room.finished!.record().actions.forEach(({ at, action }, i) => {
    if ('seat' in action && action.type !== 'connection' && action.seat !== human) {
      const asked = since.get(action.seat)!;
      took[asked.what as 'move'].push(at - asked.at);
      since.delete(action.seat);
    }
    for (const { seat } of states[0]!.players) {
      const what = waiting(states[i + 1]!, seat);
      if (!what) since.delete(seat);
      else if (since.get(seat)?.what !== what) since.set(seat, { what, at });
    }
  });
  expect(took.move.length).toBeGreaterThan(10);
  expect(Math.min(...took.move)).toBeGreaterThanOrEqual(1200);
  expect(Math.max(...took.move)).toBeLessThanOrEqual(2501);
  expect(Math.min(...took.answer, ...took.pay)).toBeGreaterThanOrEqual(800);
  expect(Math.max(...took.answer, ...took.pay)).toBeLessThanOrEqual(2001);

  // A bot is shown its own view and no more.
  expect(brain.saw.length).toBeGreaterThan(10);
  for (const { state, seat } of brain.saw) {
    expect(state).toMatchObject({ seed: 'hidden', rng: '', drawPile: [], log: [] });
    const { openHands, closedBanks } = state.config;
    for (const p of state.players) {
      if (p.seat === seat) continue;
      if (!openHands) expect(p.hand).toEqual([]);
      if (closedBanks) expect(p.bank).toEqual([]);
    }
  }
  expect(t.failed).not.toHaveBeenCalled();
});

test('the host seats and removes bots, which are ready, present and never host', () => {
  const t = withBots(0, {}, 'bots', ['Asha', 'Meher']);
  const [asha, meher] = t.members;
  const host = t.links[0]!;
  expect(t.room.lobby(meher!, { type: 'addBot' })).toBe('notHost');
  for (let i = 0; i < 3; i++) expect(t.room.lobby(asha!, { type: 'addBot' })).toBeNull();
  expect(names(host)).toEqual(['Asha', 'Meher', 'Kabir', 'Tara', 'Zoya']);
  expect(host.last.members[2]).toEqual({ index: 2, name: 'Kabir', ready: true, connected: true, host: false, you: false, bot: true, seat: null });
  expect(t.room.lobby(asha!, { type: 'addBot' })).toBe('roomFull');
  expect(t.room.lobby(asha!, { type: 'removeBot', index: 1 })).toBe('badRequest');
  expect(t.room.lobby(asha!, { type: 'removeBot', index: 3 })).toBeNull();
  expect(names(host)).toEqual(['Asha', 'Meher', 'Kabir', 'Zoya']);
  expect(t.room.lobby(meher!, { type: 'removeBot', index: 2 })).toBe('notHost');
  // New rules clear every person's ready, and no bot's.
  t.room.lobby(asha!, { type: 'settings', settings: { setsToWin: 2 } });
  expect(host.last.members.map((m) => m.ready)).toEqual([false, false, true, true]);
  // The host leaves: the chair goes to the person.
  t.room.lobby(asha!, { type: 'leave' });
  expect(t.links[1]!.last.members.map((m) => m.host)).toEqual([true, false, false]);
  t.room.lobby(meher!, { type: 'start' });
  expect(t.links[1]!.last.status).toBe('playing');
  expect(t.room.lobby(meher!, { type: 'addBot' })).toBe('gameRunning');
});

test('a person who joins a full table takes a bot\'s chair, or its name', () => {
  const t = withBots(4);
  const zoya = t.sit('zoya');
  expect(names(t.links[0]!)).toEqual(['Asha', 'Meher', 'Kabir', 'Tara', 'zoya']);
  const tara = t.sit('Tara');
  expect(names(t.links[0]!)).toEqual(['Asha', 'Meher', 'Kabir', 'zoya', 'Tara']);
  expect([zoya.bot, tara.bot]).toEqual([false, false]);
  for (const name of ['Bilal', 'Chitra']) t.sit(name);
  expect(t.links[0]!.last.members.some((m) => m.bot)).toBe(false);
  expect(t.room.join({ name: 'Dev', playerId: 'device-dev-0123456789' })).toEqual({ error: 'roomFull' });

  const roomy = withBots(1);
  roomy.sit('Meher');
  expect(names(roomy.links[0]!)).toEqual(['Asha', 'Kabir', 'Meher']);
});

test('bots stay for a rematch and for the lobby, and give way to a late friend', () => {
  const t = withBots(4, { setsToWin: 1 });
  t.start();
  playOut(t);
  const dev = t.sit('Dev');
  const link = t.connect(dev);
  expect(t.room.lobby(t.members[0]!, { type: 'rematch' })).toBeNull();
  expect(link.view.players).toHaveLength(5);
  expect(link.last.members.filter((m) => m.bot)).toHaveLength(3);
  playOut(t);
  t.room.lobby(t.members[0]!, { type: 'backToLobby' });
  expect(link.last.members.map((m) => [m.bot, m.ready])).toEqual([[false, false], [true, true], [true, true], [true, true], [false, false]]);
});

test('nobody here: the bots stop where they are, and go on when someone returns', () => {
  const t = withBots(3);
  t.start();
  const act = person(t);
  // Stop with a bot in the middle of its turn.
  for (let i = 0; i < 200 && !(t.links[0]!.view.turn.seat !== t.members[0]!.seat && t.links[0]!.view.turn.drawn); i++) {
    vi.advanceTimersByTime(500);
    act();
  }
  const { version } = t.links[0]!.view;
  const thought = brain.saw.length;
  expect(version).toBeGreaterThan(0);
  t.room.detach(t.members[0]!, t.links[0]!);
  vi.advanceTimersByTime(15 * MINUTE);
  expect(brain.saw).toHaveLength(thought);
  const back = t.connect(t.members[0]!, t.links[0]!.updates.at(-1)!.seq);
  expect(back.view.version).toBe(version + 2); // gone, and back
  t.links[0] = back;
  playOut(t);

  t.room.detach(t.members[0]!, back);
  expect(t.gone).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20 * MINUTE + 10);
  expect(t.gone).toHaveBeenCalledOnce();
});

test('the last person leaving closes the room, whatever the bots are doing', () => {
  for (const started of [false, true]) {
    const t = withBots(2);
    if (started) {
      t.start();
      vi.advanceTimersByTime(5000);
    }
    t.room.lobby(t.members[0]!, { type: 'leave' });
    expect(t.gone).toHaveBeenCalledOnce();
    const thought = brain.saw.length;
    vi.advanceTimersByTime(10 * MINUTE);
    expect(brain.saw).toHaveLength(thought);
  }
});

test.each<[string, () => PlayerAction | null]>([
  ['throws', () => { throw new Error('no idea'); }],
  ['cheats', () => ({ type: 'bank', seat: 0, card: 'cash-10-01' })],
  ['says nothing', () => null],
])('a bot that %s loses its move, not the room', (_name, broken) => {
  const t = withBots(4, { roundLimit: 3 });
  t.failed.mockImplementation((() => undefined) as never);
  brain.broken = broken;
  t.start();
  playOut(t);
  expect(t.failed).toHaveBeenCalled();
  expect(replayed(t.room).at(-1)!.players.map((p) => p.timeouts)).toEqual([0, 0, 0, 0, 0]);
});

test('on the shortest clock a bot still finishes its turns', () => {
  const t = withBots(4, { turnSeconds: 10, playsPerTurn: 6, roundLimit: 6 });
  t.start();
  playOut(t);
  expect(replayed(t.room).at(-1)!.players.map((p) => p.timeouts)).toEqual([0, 0, 0, 0, 0]);
  expect(RecordResponse.shape.record.safeParse(t.room.finished!.record()).success).toBe(true);
});
