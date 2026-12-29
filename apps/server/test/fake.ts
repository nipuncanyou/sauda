import { expect, vi } from 'vitest';
import type { RoomError, RoomView, ServerMessage } from '@sauda/contracts';
import { defaults, type ServerOptions } from '../src/options.js';
import { type Link, type Member, Room } from '../src/room.js';

export const MINUTE = 60_000;
type Update = Extract<ServerMessage, { type: 'update' }>;

export class FakeLink implements Link {
  updates: Update[] = [];
  views: RoomView[] = [];
  errors: RoomError[] = [];
  closed = false;
  msg(m: ServerMessage) { if (m.type === 'update') this.updates.push(m); }
  room(v: RoomView) { this.views.push(v); }
  error(code: RoomError) { this.errors.push(code); }
  close() { this.closed = true; }
  get view() { return this.updates.at(-1)!.stateView; }
  get last() { return this.views.at(-1)!; }
}

/** A room without sockets, for tests on a fake clock. */
export function setup(names: string[], options: Partial<ServerOptions> = {}) {
  const gone = vi.fn();
  const failed = vi.fn((_: Room, error: unknown) => { throw error; });
  const room = new Room('ABCDEF', { ...defaults(), newSeed: () => 'room', ...options }, { gone, failed });
  const sit = (name: string, playerId = `device-${name}-0123456789`) => {
    const joined = room.join({ name, playerId });
    if ('error' in joined) throw new Error(joined.error);
    return room.memberBySession(joined.sid)!;
  };
  const connect = (member: Member, lastSeq = -1) => {
    const link = new FakeLink();
    room.attach(member, link, lastSeq);
    return link;
  };
  const members = names.map((n) => sit(n));
  const links = members.map((m) => connect(m));
  const start = () => {
    members.slice(1).forEach((m) => room.lobby(m, { type: 'ready', ready: true }));
    expect(room.lobby(members[0]!, { type: 'start' })).toBeNull();
  };
  return { room, gone, failed, sit, connect, members, links, start };
}
