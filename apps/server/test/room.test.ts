import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { card, type StateView } from '@sauda/contracts';
import { legalActions, stateFromView } from '@sauda/rules';
import { defaults } from '../src/options.js';
import { Room } from '../src/room.js';
import { type FakeLink, MINUTE, setup } from './fake.js';

beforeEach(() => { vi.useFakeTimers({ now: 1_800_000_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

test('only the host starts, with two or more, all ready', () => {
  const { room, members: [asha], sit, connect } = setup(['Asha']);
  expect(room.lobby(asha!, { type: 'start' })).toBe('tooFewPlayers');
  const bilal = sit('Bilal');
  connect(bilal);
  expect(room.lobby(bilal, { type: 'start' })).toBe('notHost');
  expect(room.lobby(bilal, { type: 'settings', settings: { setsToWin: 1 } })).toBe('notHost');
  expect(room.lobby(asha!, { type: 'start' })).toBe('notReady');
  room.lobby(bilal, { type: 'ready', ready: true });
  room.lobby(asha!, { type: 'settings', settings: { setsToWin: 1, turnSeconds: 20 } });
  expect(room.lobby(asha!, { type: 'start' })).toBe('notReady'); // the rules changed under them
  room.lobby(bilal, { type: 'ready', ready: true });
  expect(room.lobby(asha!, { type: 'start' })).toBeNull();
  expect(room.lobby(asha!, { type: 'rematch' })).toBe('gameRunning');
  expect(bilal.link).not.toBeNull();
  expect((bilal.link as FakeLink).view.config).toMatchObject({ setsToWin: 1, turnSeconds: 20 });
});

test('a pause leaves every clock where it stood', () => {
  const { room, members, links, connect, start } = setup(['Asha', 'Bilal']);
  start();
  const { deadline } = links[0]!.view.turn;
  vi.advanceTimersByTime(20_000);
  members.forEach((m, i) => room.detach(m, links[i]!));
  vi.advanceTimersByTime(15 * MINUTE);

  const active = members.find((m) => m.seat === 0)!;
  const other = members.find((m) => m.seat === 1)!;
  const back = connect(active, links[members.indexOf(active)]!.updates.at(-1)!.seq);
  expect(back.view.turn).toMatchObject({ seat: 0, number: 1, deadline });
  expect(deadline! - back.updates.at(-1)!.now).toBe(25_000);

  // Still 25 seconds from here, by the wall as well.
  vi.advanceTimersByTime(24_990);
  expect(back.view.turn.number).toBe(1);
  vi.advanceTimersByTime(20);
  expect(back.view.turn).toMatchObject({ seat: 1, number: 2 });
  // The absent player's 30 seconds also stood still: 25 are gone, 5 are left.
  vi.advanceTimersByTime(4_900);
  expect(back.view.turn.number).toBe(2);
  vi.advanceTimersByTime(200);
  expect(back.view.turn).toMatchObject({ seat: 0, number: 3 });
  expect(connect(other).view.turn.number).toBe(3);
});

/** Plays from the outside, by views alone, until `found` likes a view; tries seeds in turn. */
function reach(names: string[], found: (views: StateView[]) => boolean) {
  for (let n = 0; n < 300; n++) {
    const t = setup(names, { newSeed: () => `reach-${n}` });
    t.start();
    const seated = t.members.map((member, i) => ({ member, link: t.links[i]! })).sort((a, b) => a.member.seat! - b.member.seat!);
    let clientSeq = 0;
    for (let i = 0; i < 60; i++) {
      const views = seated.map((s) => s.link.view);
      if (found(views)) return { ...t, seated };
      const { turn, phase } = views[0]!;
      if (phase === 'reaction' || phase === 'payment' || phase === 'over') break;
      const legal = legalActions(stateFromView(views[turn.seat]!), turn.seat);
      const action = legal.find((a) => a.type === 'shagun' || a.type === 'rent') ?? legal.find((a) => a.type === 'layProperty')
        ?? legal.find((a) => a.type === 'bank') ?? legal[0]!;
      t.room.intent(seated[turn.seat]!.member, ++clientSeq, action);
    }
    t.room.close(null);
  }
  throw new Error('no such position in 300 games');
}

const holds = (view: StateView, name: string) => view.hand.find((id) => { const c = card(id); return c.kind === 'action' && c.action === name; });

test('reaction answers show 700 ms after the window opened, in seat order, and open full windows', () => {
  const { seated, room, connect } = reach(['Asha', 'Bilal', 'Chitra'], (views) => {
    const { pending, phase } = views[0]!;
    const asked = phase === 'reaction' ? pending!.targets.filter((t) => t.status === 'deciding') : [];
    return asked.length === 2 && asked.some((t) => holds(views[t.seat]!, 'nahi'));
  });
  const { source, targets } = seated[0]!.link.view.pending!;
  const nahiSeat = targets.find((t) => holds(seated[t.seat]!.link.view, 'nahi'))!.seat;
  const otherSeat = targets.find((t) => t.seat !== nahiSeat)!.seat;
  const watcher = seated[source]!.link;
  const before = watcher.updates.length;

  vi.advanceTimersByTime(100);
  const first = Math.max(nahiSeat, otherSeat); // the later seat answers first, which must not show
  const act = (seat: number) => room.intent(seated[seat]!.member, 1000 + seat, seat === nahiSeat
    ? { type: 'nahi', seat, card: holds(seated[seat]!.link.view, 'nahi')!, against: source } : { type: 'accept', seat, against: source });
  expect(act(first)).toBeNull();
  expect(act(first)).toBeNull(); // a retry of the same intent
  expect(room.intent(seated[first]!.member, 2000, { type: 'accept', seat: first, against: source })).toBe('notAwaitingYou');
  vi.advanceTimersByTime(100);
  expect(act(nahiSeat + otherSeat - first)).toBeNull();
  // Not even a player's own reconnect shows that anyone has answered.
  expect(connect(seated[otherSeat]!.member).view.pending!.targets.every((t) => t.status === 'deciding')).toBe(true);
  vi.advanceTimersByTime(499);
  expect(watcher.updates).toHaveLength(before);
  vi.advanceTimersByTime(1);
  const shown = watcher.updates.slice(before);
  expect(shown.flatMap((u) => u.events).filter((e) => e.type === 'nahi' || e.type === 'accepted').map((e) => 'seat' in e && e.seat))
    .toEqual([nahiSeat, otherSeat].sort());
  const { deadline } = watcher.view.pending!.targets.find((t) => t.seat === nahiSeat)!;
  expect(deadline! - shown.at(-1)!.now).toBe(12_000);

  // Past the 700 ms there is nothing to hide, and no wait.
  vi.advanceTimersByTime(700);
  const count = watcher.updates.length;
  room.intent(seated[source]!.member, 5000, { type: 'accept', seat: source, against: nahiSeat });
  expect(watcher.updates).toHaveLength(count + 1);
});

test('a timeout that is due beats a late move', () => {
  const { room, members, links, start } = setup(['Asha', 'Bilal']);
  start();
  const active = members.find((m) => m.seat === 0)!;
  // The machine stalls: time passes and no timer has run.
  vi.setSystemTime(Date.now() + 45_001);
  expect(room.intent(active, 1, { type: 'draw', seat: 0 })).toBe('notYourTurn');
  expect(links[0]!.view.turn.number).toBe(2);
  expect(links[0]!.view.players[0]!.timeouts).toBe(1);
});

test('rooms end after two idle hours, or half an hour after a game', () => {
  const idle = setup(['Asha', 'Bilal']);
  vi.advanceTimersByTime(120 * MINUTE - 10);
  expect(idle.gone).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20);
  expect(idle.gone).toHaveBeenCalledOnce();
  expect(idle.links[0]!).toMatchObject({ errors: ['roomNotFound'], closed: true });

  const done = setup(['Asha', 'Bilal'], { rules: { setsToWin: 1, moneyToWin: 0, stuckGame: 'tiebreak' }, idleMs: 9e8 });
  done.start();
  playToEnd(done);
  expect(done.links[0]!.last.status).toBe('finished');
  vi.advanceTimersByTime(30 * MINUTE - 10);
  expect(done.gone).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20);
  expect(done.gone).toHaveBeenCalledOnce();

  const unused = vi.fn();
  new Room('ABCDEG', defaults(), { gone: unused, failed: vi.fn() });
  vi.advanceTimersByTime(5 * MINUTE + 10);
  expect(unused).toHaveBeenCalledOnce();
});

/** Lays every property it can. With one set to win that ends quickly. */
function playToEnd({ room, members, links }: ReturnType<typeof setup>): void {
  let clientSeq = Date.now();
  for (let i = 0; i < 4000 && links[0]!.last.status === 'playing'; i++) {
    const view = links[0]!.view;
    const at = members.findIndex((m) => m.seat === view.turn.seat);
    const { hand } = links[at]!.view;
    const move = (action: Parameters<Room['intent']>[2]) => room.intent(members[at]!, ++clientSeq, action);
    if (view.phase === 'awaitDraw') move({ type: 'draw', seat: 0 });
    else if (view.phase === 'discard') move({ type: 'discard', seat: 0, cards: hand.slice(0, hand.length - 7) });
    else {
      for (const card of hand) {
        for (const group of ['mitti', 'aasman', 'gulabi', 'santri', 'laal', 'peela', 'hara', 'gehra', 'rail', 'seva'] as const) {
          if (links[0]!.last.status === 'playing' && !room.intent(members[at]!, ++clientSeq, { type: 'layProperty', seat: 0, card, group })) break;
        }
      }
      move({ type: 'endTurn', seat: 0 });
    }
  }
}

test('back to the lobby, and a rematch that leaves out whoever left', () => {
  const t = setup(['Asha', 'Bilal', 'Chitra'], { rules: { setsToWin: 1, moneyToWin: 0 } });
  t.start();
  playToEnd(t);
  const [asha, bilal, chitra] = t.members;
  expect(t.room.lobby(bilal!, { type: 'rematch' })).toBe('notHost');
  t.room.lobby(chitra!, { type: 'leave' });
  expect(t.room.lobby(asha!, { type: 'rematch' })).toBeNull();
  expect(t.links[0]!.last).toMatchObject({ status: 'playing', gameNumber: 2 });
  expect(t.links[0]!.view.players).toHaveLength(2);
  playToEnd(t);
  expect(t.room.lobby(asha!, { type: 'backToLobby' })).toBeNull();
  expect(t.links[0]!.last).toMatchObject({ status: 'lobby', members: [{ seat: null, ready: false }, { seat: null, ready: false }] });
  expect(t.room.finished!.gameNumber).toBe(2);
});

test('the host leaving passes the chair on, and the last one out ends the room', () => {
  const { room, members: [asha, bilal, chitra], links, gone } = setup(['Asha', 'Bilal', 'Chitra']);
  room.lobby(asha!, { type: 'leave' });
  expect(links[0]!.closed).toBe(true);
  expect(links[1]!.last.members.map((m) => [m.name, m.host])).toEqual([['Bilal', true], ['Chitra', false]]);
  // A host who only lost the connection keeps the chair for two minutes.
  room.detach(bilal!, links[1]!);
  vi.advanceTimersByTime(2 * MINUTE - 10);
  expect(links[2]!.last.members[1]!.host).toBe(false);
  vi.advanceTimersByTime(20);
  expect(links[2]!.last.members[1]!.host).toBe(true);
  room.lobby(chitra!, { type: 'leave' });
  room.lobby(bilal!, { type: 'leave' });
  expect(gone).toHaveBeenCalledOnce();
});

test('a locked room takes nobody new, but lets its own people back in', () => {
  const { room, members: [asha, bilal], links } = setup(['Asha', 'Bilal']);
  room.lobby(asha!, { type: 'settings', settings: { locked: true, startHand: 10, handLimit: 6 } });
  expect(links[1]!.last.settings).toMatchObject({ locked: true, startHand: 6, handLimit: 6 });
  expect(room.join({ name: 'Farah', playerId: 'device-farah-0123456789' })).toEqual({ error: 'roomLocked' });
  expect(room.join({ name: 'Bilal', playerId: bilal!.playerId })).toEqual({ sid: bilal!.sid });
});

test('substitutes sit down only where the host allows it and the seat is free', () => {
  const t = setup(['Asha', 'Bilal', 'Chitra']);
  t.room.lobby(t.members[0]!, { type: 'settings', settings: { allowSubstitutes: true } });
  t.start();
  const [, bilal] = t.members;
  const { seat, sid } = bilal!;
  const farah = { name: 'Farah', playerId: 'device-farah-0123456789' };
  expect(t.room.join(farah)).toEqual({ error: 'gameRunning' });
  t.room.detach(bilal!, t.links[1]!);
  vi.advanceTimersByTime(MINUTE);
  expect(t.room.join(farah)).toEqual({ error: 'gameRunning' });
  vi.advanceTimersByTime(MINUTE);
  const sub = t.sit('Farah', farah.playerId);
  expect(sub.seat).toBe(seat);
  expect(t.room.memberBySession(sid)).toBeNull();
  const link = t.connect(sub);
  expect(link.view.you).toBe(seat);
  expect(link.last.members[1]).toMatchObject({ name: 'Farah', seat, connected: true });
  expect(link.view.players[seat!]!.connected).toBe(true);

  const closed = setup(['Asha', 'Bilal']);
  closed.start();
  closed.room.lobby(closed.members[1]!, { type: 'leave' });
  expect(closed.room.join(farah)).toEqual({ error: 'gameRunning' });
  // The one who left may still come back to their own seat.
  expect(closed.sit('Bilal').seat).not.toBeNull();
});
