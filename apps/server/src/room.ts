import { createHash } from 'node:crypto';
import {
  DEFAULT_RULES, RoomSettings, settleRules,
  type GameEvent, type GameRecord, type JoinRequest, type LobbyAction, type PlayerAction, type RejectCode,
  type RoomError, type RoomView, type ServerMessage,
} from '@sauda/contracts';
import { Game, type Verdict } from './game.js';
import type { ServerOptions } from './options.js';
import { newSessionId } from './session.js';

/** One live socket, as a room sees it. */
export interface Link {
  msg(message: ServerMessage): void;
  room(view: RoomView): void;
  error(code: RoomError): void;
  close(): void;
}

type Reply = Extract<ServerMessage, { type: 'ack' | 'reject' }>;

/** Remembers what each clientSeq was told, across every socket of a session. */
class Replies {
  /** Actions are kept as digests: a payment can be 8 KB, and one client could fill megabytes with them. */
  private readonly told = new Map<number, { action: string; reply: Reply }>();
  private floor = 0;

  find(clientSeq: number, action: string): Reply | null {
    const old = this.told.get(clientSeq);
    if (old?.action === action) return old.reply;
    if (old || clientSeq <= this.floor) return { type: 'reject', clientSeq, code: 'noChange', detail: 'clientSeqUsed' };
    return null;
  }

  add(action: string, reply: Reply): void {
    this.told.set(reply.clientSeq, { action, reply });
    if (this.told.size <= 64) return;
    const oldest = this.told.keys().next().value!;
    this.told.delete(oldest);
    this.floor = Math.max(this.floor, oldest);
  }
}

export interface Member {
  sid: string;
  playerId: string;
  name: string;
  ready: boolean;
  host: boolean;
  /** Played by the server: no link, no session, and never away. */
  bot: boolean;
  /** Pressed leave. Kept while a game runs so that the seat still has a name, and can be taken back. */
  left: boolean;
  seat: number | null;
  link: Link | null;
  awaySince: number;
  /** Highest event number sent in the current game. A larger lastSeq belongs to another game. */
  sentSeq: number;
  replies: Replies;
}

export interface Finished {
  gameNumber: number;
  /** Made when first asked for, so the winning move is not held up by a replay. */
  record: () => GameRecord;
  seats: { playerId: string; name: string; seat: number; bot: boolean }[];
}

const MAX_MEMBERS = 5;
/** As many as there are chairs, so one is always free for the next bot. */
const BOT_NAMES = ['Meher', 'Kabir', 'Tara', 'Zoya', 'Rohan'];
/** Joiners are kept in a name, since Hindi needs them, but cannot make two names different. */
const plainName = (name: string) => name.normalize('NFKC').toLowerCase().replace(/[\u200C\u200D]/g, '');
const sameName = (a: string, b: string) => plainName(a) === plainName(b);

/** Fills in defaults and settles clashes, so the lobby shows exactly what will be played. */
function settle(chosen: Partial<RoomSettings>): RoomSettings {
  const wanted = Object.fromEntries(Object.entries(chosen).filter(([, value]) => value !== undefined));
  return RoomSettings.parse({ ...wanted, ...settleRules({ ...DEFAULT_RULES, ...wanted }) });
}

export class Room {
  private members: Member[] = [];
  private status: RoomView['status'] = 'lobby';
  private settings = settle({ allowSubstitutes: false, locked: false });
  private gameNumber = 0;
  private game: Game | null = null;
  private finishedAt = 0;
  private activeAt = Date.now();
  private used = false;
  private timer: NodeJS.Timeout | undefined;
  private closed = false;
  finished: Finished | null = null;

  constructor(
    readonly code: string,
    private readonly options: ServerOptions,
    private readonly hooks: { gone: (room: Room) => void; failed: (room: Room, error: unknown) => void },
  ) {
    this.arm();
  }

  // Joining

  memberBySession(sid: string): Member | null {
    return this.members.find((m) => m.sid === sid && !m.left && !m.bot) ?? null;
  }

  join({ name, playerId }: JoinRequest): { sid: string } | { error: RoomError } {
    const known = this.members.find((m) => m.playerId === playerId && !m.bot);
    const namesake = this.members.find((m) => m !== known && !this.expired(m) && sameName(m.name, name));
    // Between games a bot gives up its name to a person.
    if (namesake && (!namesake.bot || this.status === 'playing')) return { error: 'nameTaken' };
    this.activeAt = Date.now();
    let member = known;
    if (known) {
      if (known.left) this.giveSeat(known, playerId);
      if (this.status === 'lobby') known.name = name;
    } else if (this.settings.locked) {
      return { error: 'roomLocked' };
    } else if (this.status === 'playing') {
      const seat = this.settings.allowSubstitutes ? this.freeSeat() : undefined;
      if (!seat) return { error: 'gameRunning' };
      this.dismiss(seat);
      this.giveSeat(seat, playerId);
      seat.name = name;
      member = seat;
    } else {
      if (this.members.length >= MAX_MEMBERS) this.dropOne();
      if (this.members.length >= MAX_MEMBERS) return { error: 'roomFull' };
      member = this.sitDown(playerId, name, false);
    }
    if (namesake && this.members.includes(namesake)) namesake.name = this.botName();
    this.passHost();
    this.showRoom();
    this.arm();
    return { sid: member!.sid };
  }

  private sitDown(playerId: string, name: string, bot: boolean): Member {
    const member: Member = {
      sid: newSessionId(), playerId, name, ready: bot, host: false, bot, left: false, seat: null,
      link: null, awaySince: Date.now(), sentSeq: -1, replies: new Replies(),
    };
    this.members.push(member);
    return member;
  }

  private botName(): string {
    return BOT_NAMES.find((name) => !this.members.some((m) => sameName(m.name, name)))!;
  }

  /** A fresh session for a seat: old tokens for it stop working. */
  private giveSeat(member: Member, playerId: string): void {
    Object.assign(member, {
      sid: newSessionId(), playerId, left: false, ready: false, host: false,
      awaySince: Date.now(), sentSeq: -1, replies: new Replies(),
    });
  }

  private expired(m: Member): boolean {
    return !m.bot && (m.left || (!m.link && Date.now() - m.awaySince >= this.options.seatHoldMs));
  }

  private freeSeat(): Member | undefined {
    return this.members.filter((m) => this.expired(m)).sort((a, b) => a.awaySince - b.awaySince)[0];
  }

  /** Makes room for a person: first a chair somebody left, then the newest bot, then whoever has been gone too long. */
  private dropOne(): void {
    const seat = this.members.find((m) => m.left) ?? this.members.findLast((m) => m.bot) ?? this.freeSeat();
    if (seat) this.members = this.members.filter((m) => m !== seat);
  }

  // Sockets

  attach(member: Member, link: Link, lastSeq: number): void {
    this.used = true;
    this.activeAt = Date.now();
    const { link: older } = member;
    member.link = null;
    if (older) {
      older.error('openedElsewhere');
      older.close();
    } else if (member.seat !== null && this.status === 'playing') {
      this.game!.connection(member.seat, true);
    }
    member.link = link;
    this.passHost();
    this.showRoom();
    this.sync(member, lastSeq);
    this.arm();
  }

  /** The socket closed. A socket that was already replaced changes nothing. */
  detach(member: Member, link: Link): void {
    if (member.link !== link) return;
    member.link = null;
    member.awaySince = Date.now();
    this.nowAway(member);
    this.showRoom();
    this.arm();
  }

  private nowAway(member: Member): void {
    if (this.status !== 'playing' || member.seat === null) return;
    this.game!.connection(member.seat, false);
    if (this.members.every((m) => !m.link || m.seat === null)) this.game!.pause();
  }

  private dismiss(member: Member): void {
    member.link?.error('sessionExpired');
    member.link?.close();
    member.link = null;
  }

  sync(member: Member, lastSeq: number): void {
    if (!this.game || member.seat === null || !member.link) return;
    const from = lastSeq > member.sentSeq ? Infinity : lastSeq;
    const update = this.game.resume(member.seat, from, this.options.maxTail);
    member.sentSeq = update.seq;
    member.link.msg(update);
  }

  // The game

  /** Returns the code if the move was refused, so the caller can count strikes. A repeat is never counted, nor is our own fault. */
  intent(member: Member, clientSeq: number, action: PlayerAction): RejectCode | null {
    this.activeAt = Date.now();
    const digest = createHash('sha256').update(JSON.stringify({ ...action, seat: 0 })).digest('base64');
    const old = member.replies.find(clientSeq, digest);
    if (old) {
      member.link?.msg(old);
      return null;
    }
    const reply = (r: Reply) => {
      member.replies.add(digest, r);
      member.link?.msg(r);
    };
    // The ack goes out before the update it causes, so this buffers what `play` broadcasts.
    let faulted = false;
    let verdict: Verdict = { ok: false, code: 'wrongCard', detail: 'serverFault' };
    const after = this.holdBroadcasts(() => {
      try {
        verdict = !this.game ? { ok: false, code: 'wrongPhase' }
          : member.seat === null ? { ok: false, code: 'notYourTurn' }
          : this.game.play({ ...action, seat: member.seat });
      } catch (error) {
        // The engine is pure, so the state is untouched: one bad move must not cost the table its game.
        faulted = true;
        this.hooks.failed(this, error);
      }
    });
    if (verdict.ok) reply({ type: 'ack', clientSeq });
    else reply({ type: 'reject', clientSeq, code: verdict.code, ...(verdict.detail ? { detail: verdict.detail } : {}) });
    after();
    this.arm();
    return verdict.ok || faulted ? null : verdict.code;
  }

  private buffer: (() => void)[] | null = null;
  private holdBroadcasts(work: () => void): () => void {
    const sends: (() => void)[] = [];
    this.buffer = sends;
    try { work(); } finally { this.buffer = null; }
    return () => sends.forEach((send) => send());
  }

  private changed(events: GameEvent[]): void {
    const game = this.game!;
    const { over } = game;
    for (const member of this.members) {
      if (!member.link || member.seat === null) continue;
      const update = game.update(member.seat, events);
      const { link } = member;
      member.sentSeq = update.seq;
      if (this.buffer) this.buffer.push(() => link.msg(update));
      else link.msg(update);
    }
    if (over) this.finish();
  }

  private finish(): void {
    this.status = 'finished';
    this.finishedAt = Date.now();
    const game = this.game!;
    this.finished = {
      gameNumber: this.gameNumber,
      record: () => game.publicRecord(),
      seats: this.members.filter((m) => m.seat !== null).map(({ playerId, name, seat, bot }) => ({ playerId, name, seat: seat!, bot })),
    };
    if (this.buffer) this.buffer.push(() => this.showRoom());
    else this.showRoom();
  }

  // The lobby

  lobby(member: Member, action: LobbyAction): RoomError | null {
    this.activeAt = Date.now();
    const error = this.lobbyAction(member, action);
    if (!error && !this.closed) {
      this.showRoom();
      this.arm();
    }
    return error;
  }

  private lobbyAction(member: Member, action: LobbyAction): RoomError | null {
    if (action.type === 'leave') return this.leave(member);
    if (action.type !== 'ready' && !member.host) return 'notHost';
    const wanted = action.type === 'rematch' || action.type === 'backToLobby' ? 'finished' : 'lobby';
    if (this.status !== wanted) return this.status === 'playing' ? 'gameRunning' : 'badRequest';
    switch (action.type) {
      case 'ready':
        member.ready = action.ready;
        return null;
      case 'settings':
        this.settings = settle({ ...this.settings, ...action.settings } as Partial<RoomSettings>);
        // Nobody starts under rules they have not seen.
        for (const m of this.members) m.ready = m.bot;
        return null;
      case 'addBot':
        if (this.members.length >= MAX_MEMBERS) return 'roomFull';
        this.sitDown(`bot-${newSessionId()}`, this.botName(), true);
        return null;
      case 'removeBot': {
        const bot = this.members[action.index];
        if (!bot?.bot) return 'badRequest';
        this.members = this.members.filter((m) => m !== bot);
        return null;
      }
      case 'start': return this.start(false);
      case 'rematch': return this.start(true);
      case 'backToLobby':
        this.members = this.members.filter((m) => !m.left);
        for (const m of this.members) Object.assign(m, { ready: m.bot, seat: null, sentSeq: -1 });
        this.game = null;
        this.status = 'lobby';
        return null;
    }
  }

  private start(rematch: boolean): RoomError | null {
    // Someone long gone must not block the table, nor be dealt a hand. Pressing start is the host's own ready.
    const players = this.members.filter((m) => !this.expired(m));
    if (players.length < 2) return 'tooFewPlayers';
    if (!rematch && players.some((m) => !m.ready && !m.host)) return 'notReady';
    this.members = players;
    const { allowSubstitutes: _s, locked: _l, ...rules } = this.settings;
    const game = new Game({
      seed: this.options.newSeed(),
      players: players.map((m) => ({ id: m.playerId, name: m.name })),
      config: { ...rules, ...this.options.rules },
      holdMs: this.options.reactionHoldMs,
      freeMovesPerTurn: this.options.freeMovesPerTurn,
      bots: new Set(players.filter((m) => m.bot).map((m) => m.playerId)),
      botPace: this.options.botPace,
      botSeed: this.options.newBotSeed(),
      fault: (error) => this.hooks.failed(this, error),
      changed: (events) => this.changed(events),
    });
    this.game = game;
    this.gameNumber += 1;
    this.status = 'playing';
    for (const m of players) Object.assign(m, { ready: m.bot, seat: game.seatOf(m.playerId), sentSeq: -1 });
    this.showRoom();
    for (const m of players) this.sync(m, -1);
    for (const m of players) if (!m.link && !m.bot) game.connection(m.seat!, false);
    return null;
  }

  private leave(member: Member): null {
    const { link } = member;
    member.link = null;
    member.left = true;
    member.awaySince = Date.now();
    link?.close();
    if (this.members.every((m) => m.left || m.bot)) {
      this.close(null);
      return null;
    }
    this.nowAway(member);
    if (this.status !== 'playing') this.members = this.members.filter((m) => m !== member);
    this.passHost();
    return null;
  }

  /** The chair goes to whoever joined first and is here, once its owner has left or been away too long. */
  private passHost(): void {
    const host = this.members.find((m) => m.host);
    if (host && !this.expired(host)) return;
    const next = this.members.find((m) => m.link) ?? (host && !host.left ? host : this.members.find((m) => !m.left && !m.bot));
    if (host) host.host = false;
    if (next) next.host = true;
  }

  private showRoom(): void {
    for (const to of this.members) {
      to.link?.room({
        code: this.code,
        status: this.status,
        members: this.members.map((m, index) => ({
          index, name: m.name, ready: m.ready, connected: m.bot || m.link !== null, host: m.host, you: m === to, bot: m.bot, seat: m.seat,
        })),
        settings: { ...this.settings },
        gameNumber: this.gameNumber,
      });
    }
  }

  // Time

  private expiresAt(): number {
    let idle = this.activeAt + (this.used ? this.options.idleMs : this.options.unusedMs);
    if (this.used && !this.members.some((m) => m.link)) {
      const lastSeen = Math.max(...this.members.filter((m) => !m.bot).map((m) => m.awaySince));
      idle = Math.min(idle, lastSeen + this.options.abandonedMs);
    }
    return this.status === 'finished' ? Math.min(idle, this.finishedAt + this.options.finishedMs) : idle;
  }

  /** One timer per room, for whichever comes first: the game's clocks, the host's chair, or the end. */
  private arm(): void {
    clearTimeout(this.timer);
    if (this.closed) return;
    const now = Date.now();
    let wait = this.expiresAt() - now;
    const host = this.members.find((m) => m.host);
    if (host && !host.link && this.members.some((m) => m.link)) wait = Math.min(wait, host.awaySince + this.options.seatHoldMs - now);
    wait = Math.min(wait, this.game?.wait() ?? Infinity);
    this.timer = setTimeout(() => this.tick(), Math.max(1, Math.ceil(wait)));
  }

  private tick(): void {
    try {
      if (Date.now() >= this.expiresAt()) return this.close('roomNotFound');
      this.game?.advance();
      const host = this.members.find((m) => m.host);
      this.passHost();
      if (host && !host.host) this.showRoom();
      this.arm();
    } catch (error) {
      this.fail(error);
    }
  }

  /** A fault in one game costs one room, not the process and every other table. */
  fail(error: unknown): void {
    this.hooks.failed(this, error);
    this.close('roomNotFound');
  }

  close(why: RoomError | null): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    for (const m of this.members) {
      const { link } = m;
      m.link = null;
      if (why) link?.error(why);
      link?.close();
    }
    this.hooks.gone(this);
  }
}
