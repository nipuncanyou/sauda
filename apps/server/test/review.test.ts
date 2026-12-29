import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CardId, GameState, PlayerAction } from '@sauda/contracts';
import { Game } from '../src/game.js';
import { network } from '../src/http.js';
import { defaults } from '../src/options.js';
import { Rooms } from '../src/rooms.js';
import { setup } from './fake.js';

/** Faults found by review, each with the sequence that showed it. */
beforeEach(() => { vi.useFakeTimers({ now: 1_800_000_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

/** Swaps cards around so that each seat holds these. The deck stays whole. */
function deal(state: GameState, hands: CardId[][]): GameState {
  const s = structuredClone(state);
  const wanted = new Set(hands.flat());
  const spare = [...s.players.flatMap((p) => p.hand), ...s.drawPile].filter((id) => !wanted.has(id));
  s.players.forEach((p, i) => { p.hand = [...hands[i]!, ...spare.splice(0, 2)]; });
  s.players.forEach((p) => { p.bank = spare.splice(spare.findIndex((id) => id.startsWith('cash-')), 1); });
  s.drawPile = spare;
  return s;
}

function threeSeats(fault = vi.fn((error: unknown) => { throw error; })) {
  const game = new Game({
    seed: 'review', players: ['a', 'b', 'c'].map((id) => ({ id, name: id })), config: {}, holdMs: 700, freeMovesPerTurn: 60,
    bots: new Set(), botPace: { move: [1, 1], answer: [1, 1] }, botSeed: 1, fault, changed: () => {},
  });
  const inside = game as unknown as { state: GameState; held: { due: number; action: PlayerAction }[] };
  inside.state = deal(inside.state, [['act-shagun-01', 'act-nahi-01'], ['act-nahi-02'], ['act-nahi-03']]);
  const play = (action: PlayerAction) => game.play(action);
  const settle = () => { vi.advanceTimersByTime(701); game.advance(); };
  expect(play({ type: 'draw', seat: 0 }).ok).toBe(true);
  expect(play({ type: 'shagun', seat: 0, card: 'act-shagun-01' }).ok).toBe(true);
  return { game, inside, play, settle, fault };
}

test('one "say no" card cannot be promised to two players at once', () => {
  const { inside, play, settle } = threeSeats();
  play({ type: 'nahi', seat: 1, card: 'act-nahi-02', against: 0 });
  play({ type: 'nahi', seat: 2, card: 'act-nahi-03', against: 0 });
  settle();
  expect(inside.state.pending!.targets.map((t) => t.status)).toEqual(['countered', 'countered']);
  expect(play({ type: 'nahi', seat: 0, card: 'act-nahi-01', against: 1 })).toEqual({ ok: true });
  expect(play({ type: 'nahi', seat: 0, card: 'act-nahi-01', against: 2 })).toMatchObject({ ok: false, code: 'notAwaitingYou' });
  expect(settle).not.toThrow();
  expect(inside.state.pending!.targets.map((t) => t.status).sort()).toEqual(['countered', 'deciding']);
});

test('a held answer that no longer fits is logged and dropped, and the clock settles the question', () => {
  const { game, inside, settle, fault } = threeSeats(vi.fn());
  inside.held.push({ due: 0, action: { type: 'nahi', seat: 1, card: 'act-nahi-01', against: 0 } });
  expect(settle).not.toThrow();
  expect(fault).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(60_000);
  game.advance();
  expect(inside.state.pending!.targets.some((t) => t.status === 'deciding')).toBe(false);
});

test('a chair somebody left is filled before a bot has to stand up', () => {
  const t = setup(['Asha', 'Dev']);
  for (let i = 0; i < 3; i++) t.room.lobby(t.members[0]!, { type: 'addBot' });
  t.start();
  t.room.lobby(t.members[1]!, { type: 'leave' });
  (t.room as unknown as { status: string }).status = 'finished';
  t.sit('Isha');
  const { members } = t.links[0]!.last;
  expect(members.map((m) => m.name)).not.toContain('Dev');
  expect(members.map((m) => m.name)).toContain('Isha');
  expect(members.filter((m) => m.bot)).toHaveLength(3);
});

test('a fault of ours is not counted against the player', () => {
  const failed = vi.fn();
  const t = setup(['Asha', 'Dev']);
  (t.room as unknown as { hooks: { failed: unknown } }).hooks = { gone: vi.fn(), failed } as never;
  t.start();
  vi.spyOn(Game.prototype, 'play').mockImplementationOnce(() => { throw new Error('engine'); });
  expect(t.room.intent(t.members[0]!, 1, { type: 'draw', seat: 0 })).toBeNull();
  expect(failed).toHaveBeenCalledOnce();
});

test('free moves run out within one turn, and only there', () => {
  const { inside, game } = threeSeats();
  const apply = vi.spyOn(game as unknown as { apply: () => { ok: boolean } }, 'apply').mockReturnValue({ ok: true });
  const move = { type: 'moveWild', seat: 0, card: 'wild-any-01', group: 'laal' } as const;
  for (let i = 0; i < 60; i++) expect(game.play(move)).toEqual({ ok: true });
  expect(game.play(move)).toMatchObject({ ok: false, detail: 'tooManyMoves' });
  inside.state = { ...inside.state, turn: { ...inside.state.turn, number: 2 } };
  expect(game.play(move)).toEqual({ ok: true });
  apply.mockRestore();
});

test('a room everybody walked away from closes in twenty minutes, and not while someone is there', () => {
  const t = setup(['Asha', 'Dev']);
  vi.advanceTimersByTime(30 * 60_000);
  expect(t.gone).not.toHaveBeenCalled();
  t.members.forEach((m, i) => t.room.detach(m, t.links[i]!));
  vi.advanceTimersByTime(19 * 60_000);
  expect(t.gone).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2 * 60_000);
  expect(t.gone).toHaveBeenCalledOnce();
});

test('one address can hold only so many rooms, and gets the place back when one closes', () => {
  const rooms = new Rooms({ ...defaults(), maxRoomsPerAddress: 2 }, () => {});
  const make = (address: string) => rooms.create({ name: 'Asha', playerId: 'device-0123456789abcd' }, address);
  const first = make('a');
  make('a');
  expect(make('a')).toEqual({ error: 'tooManyRequests' });
  expect(make('b')).toHaveProperty('code');
  const found = rooms.find((first as { token: string }).token);
  if ('error' in found) throw new Error(found.error);
  found.room.close(null);
  expect(make('a')).toHaveProperty('code');
  rooms.shutdown();
});

test('an IPv6 home counts as one address', () => {
  expect(network('2401:4900:1c2a:7::1')).toBe('2401:4900:1c2a:7::/64');
  expect(network('2401:4900:1c2a:0007:aaaa:bbbb:cccc:dddd')).toBe('2401:4900:1c2a:7::/64');
  expect(network('2401::1')).toBe('2401:0:0:0::/64');
  expect(network('::ffff:10.0.0.1')).toBe('::ffff:10.0.0.1');
  expect(network('10.0.0.1')).toBe('10.0.0.1');
});

test('an invisible joiner does not make a new name', () => {
  const t = setup(['Asha']);
  expect(t.room.join({ name: 'As\u200Dha', playerId: 'device-other-0123456789' })).toEqual({ error: 'nameTaken' });
});
