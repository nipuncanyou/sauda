import type { JoinRequest, JoinResponse, RoomError } from '@sauda/contracts';
import type { ServerOptions } from './options.js';
import { type Member, Room } from './room.js';
import { newRoomCode, Sessions } from './session.js';

export type Found = { room: Room; member: Member } | { error: RoomError };

/** Every room in this process. There is no other copy. */
export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly bootedAt = Date.now();
  readonly sessions: Sessions;
  closing = false;

  constructor(private readonly options: ServerOptions, private readonly failed: (code: string, error: unknown) => void) {
    this.sessions = new Sessions(options.sessionSecret, options.sessionMs);
  }

  get size(): number { return this.rooms.size; }

  private readonly made = new Map<string, number>();

  create(who: JoinRequest, address: string): JoinResponse | { error: RoomError } {
    if (this.closing) return { error: 'serverRestarting' };
    const mine = this.made.get(address) ?? 0;
    if (this.rooms.size >= this.options.maxRooms || mine >= this.options.maxRoomsPerAddress) return { error: 'tooManyRequests' };
    this.made.set(address, mine + 1);
    let code: string;
    do code = newRoomCode(); while (this.rooms.has(code));
    this.rooms.set(code, new Room(code, this.options, {
      gone: (room) => {
        this.rooms.delete(room.code);
        const left = this.made.get(address)! - 1;
        if (left > 0) this.made.set(address, left);
        else this.made.delete(address);
      },
      failed: (room, error) => this.failed(room.code, error),
    }));
    return this.join(code, who);
  }

  join(code: string, who: JoinRequest): JoinResponse | { error: RoomError } {
    if (this.closing) return { error: 'serverRestarting' };
    const room = this.rooms.get(code);
    if (!room) return { error: 'roomNotFound' };
    const joined = room.join(who);
    return 'error' in joined ? joined : { code, token: this.sessions.issue(code, joined.sid) };
  }

  find(token: unknown): Found {
    if (this.closing) return { error: 'serverRestarting' };
    const claims = this.sessions.verify(token);
    if (!claims) return { error: 'sessionExpired' };
    const room = this.rooms.get(claims.code);
    // A good token from before this process started: its room went down with the last one.
    if (!room) return { error: claims.issuedAt < this.bootedAt ? 'serverRestarting' : 'roomNotFound' };
    const member = room.memberBySession(claims.sid);
    return member ? { room, member } : { error: 'sessionExpired' };
  }

  /** Games live in memory only, so this ends them. Everyone is told why. */
  shutdown(): void {
    this.closing = true;
    for (const room of [...this.rooms.values()]) room.close('serverRestarting');
  }
}
