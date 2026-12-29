import { zoneKey, type Beat, type Scene, type SceneCard, type TableProps } from '../scene/types.ts';
import { timingOf } from '../scene/timing.ts';
import { ASPECT, placeCard, setFacts, type Place, type SetFacts } from './layout.ts';
import { project, scaleAt, unproject, type Optics } from './optics.ts';
import { clamp, hash, hashKey, noise, smooth, Spring } from './spring.ts';

/**
 * What moves, and how. No Three.js here: this turns scenes and beats into poses, and can be tested on its own.
 * State is already final when a beat starts, so every card always knows where it must end up. A beat only decides
 * when each card lets go of its old place, and how high it goes on the way.
 */

/** Card thickness as a share of its width. Real stock is 0.005; at 96 px that is half a pixel, so ours is a little stouter. */
export const THICK = 0.0085;
/** Spacing of cards inside the draw pile, true to life. */
const PITCH = 0.0052;
/** Past a small deck the pile grows slowly, so three decks still sit inside their place and clear of the count below. */
const tall = (n: number) => Math.min(n, 30 + Math.max(0, n - 30) * 0.12);
const DEG = Math.PI / 180;

export interface Pose {
  key: string; card: string | null; as: string | undefined;
  x: number; y: number; z: number;
  /** World width. */
  w: number;
  yaw: number; flip: number; tx: number; ty: number;
  curl: number; cdx: number; cdy: number;
  alpha: number; shimmer: number;
  /** Height above whatever it lies on, for the shadow. */
  h: number;
  /** 1 for a card, more for a slab of the draw pile. */
  stack: number;
  /** How much of a shadow it casts. */
  shade: number;
  /** Width in CSS pixels where it rests: decides which drawing of the face is used. */
  px: number;
  /** On the top card of a set: cards held and the rent it earns. */
  held?: number | undefined; rent?: number | undefined;
}
export interface Coin { x: number; y: number; z: number; r: number; spin: number; rx: number; ry: number; alpha: number }
export interface Ink { text: string; x: number; y: number; size: number; shown: number; alpha: number; id: number }
export interface Frame {
  cards: Pose[]; coins: Coin[]; inks: Ink[];
  dim: number; bell: number;
  stamp: { x: number; y: number; z: number; w: number } | null;
  /** 0 still, 1 a gust in the leaves. */
  wind: number;
}

type Style = 'slide' | 'fly' | 'snap' | 'fade' | 'show';
class Actor {
  card: SceneCard;
  x = new Spring(0, 0); y = new Spring(0, 0); z = new Spring(0, 0, 520, 40); w = new Spring(1, 1, 420, 29);
  /** Leaders: the point the card chases, which itself chases the slot. Gives a soft start as well as a soft stop. */
  lx = new Spring(0, 0); ly = new Spring(0, 0);
  yaw = new Spring(0, 0, 300, 26); flip = new Spring(0, 0, 560, 33);
  tx = new Spring(0, 0, 260, 22); ty = new Spring(0, 0, 260, 22); curl = new Spring(0, 0, 420, 17);
  cdx = 0; cdy = 1;
  rx = 0; ry = 0; rz = 0; rw = 1; ryaw = 0; rflip = 0; rh = 0;
  style: Style = 'slide'; delay = 0; waited = 0; dist = 1; H = 0; seed: number; flying = false; settled = true;
  alpha = 1; fade: { t: number; jump: boolean; dead?: boolean } | null = null;
  shimmer = -1; show = 0; place: Place | null = null; drag = false; inPile = false; held: number | undefined; rent: number | undefined; pace = 1;
  constructor(card: SceneCard) { this.card = card; this.seed = hashKey(card.key); }
}

interface CoinBody extends Coin { vx: number; vy: number; vz: number; wait: number; rest: number; floor: number; vs: number }
type Timer = { t: number; run: () => void };

export class Motion {
  private actors = new Map<string, Actor>();
  private leaving: Actor[] = [];
  private coins: CoinBody[] = [];
  private inks: (Ink & { age: number; hold: number; per: number })[] = [];
  private timers: Timer[] = [];
  private beat: Beat | null = null; private beatT = 0; private beatMin = 0; private waiting = new Set<Actor>();
  private seen = -Infinity; private first = true;
  private pile = new Spring(0, 0, 300, 30); private pileLift = new Spring(0, 0, 240, 17); private pileSplit = new Spring(0, 0, 150, 20);
  private dim = new Spring(0, 0, 2600, 96); private bell = new Spring(0, 0, 190, 2.6);
  private stampZ = new Spring(0, 0, 700, 44); private stampAt: { x: number; y: number; w: number; top: number } | null = null;
  private wind = new Spring(0, 0, 9, 6);
  private scene: Scene | null = null; private slots: TableProps['slots'] = new Map();
  private drag: TableProps['drag'] = null; private lifted: string | null = null; private raised: TableProps['raised'];
  private dragV = [0, 0]; private dragAt = [0, 0];
  reduced = false;
  faceReady: (a: { card: string; as: string | undefined; px: number; held?: number | undefined; rent?: number | undefined }) => boolean = () => true;
  private facts: SetFacts = new Map(); private pileInCards = false; private left = 0;
  active = true;
  private clock = 0;

  constructor(private o: Optics, private done: (id: number) => void) {}

  resize(o: Optics) { this.o = o; if (this.scene) { this.retarget(true); this.finish(false); } }

  set(p: Pick<TableProps, 'scene' | 'slots' | 'drag' | 'lifted' | 'raised' | 'reducedMotion'>) {
    this.reduced = p.reducedMotion;
    const same = this.scene === p.scene, slotsChanged = this.slots !== p.slots;
    this.drag = p.drag; this.lifted = p.lifted; this.raised = p.raised;
    this.slots = p.slots;
    if (!same) this.takeScene(p.scene);
    else if (slotsChanged) this.retarget(false);
    this.applyHold();
    this.active = true;
  }

  /** Ends every movement now, exactly at rest. */
  finish(tellQueue = true) {
    for (const a of this.actors.values()) this.land(a);
    this.leaving = []; this.coins = []; this.inks = []; this.timers = []; this.stampAt = null; this.waiting.clear();
    for (const s of [this.pileLift, this.pileSplit, this.dim, this.bell, this.wind]) s.set(0);
    this.pile.set(this.left);
    this.active = true;
    if (tellQueue) this.endBeat();
  }

  /* ---- scenes ---------------------------------------------------------- */

  private takeScene(scene: Scene) {
    const prev = this.left; this.scene = scene; this.facts = setFacts(scene);
    // The draw pile is one object here, not a hundred cards. Its height is the number of cards still shown in it.
    const table = scene.cards.filter((c) => c.zone.at !== 'draw'), inPile = scene.cards.length - table.length; this.pileInCards ||= inPile > 0;
    this.left = this.pileInCards ? inPile : scene.drawCount;
    const beat = scene.beat && scene.beat.id !== this.seen ? scene.beat : null;
    if (!scene.beat) { this.beat = null; this.waiting.clear(); }
    const gone = new Map(this.actors);
    const fresh: Actor[] = [];
    for (const c of table) {
      let a = this.actors.get(c.key);
      if (a) { gone.delete(c.key); a.card = c; } else { a = new Actor(c); this.actors.set(c.key, a); fresh.push(a); a.settled = false; }
    }
    const moved = new Set<Actor>();
    for (const a of this.actors.values()) if (!gone.has(a.card.key) && this.aim(a)) moved.add(a);
    // A card we could not see gets its real name when it is played or drawn. Carry its place over.
    for (const a of fresh) {
      const inBeat = beat?.cards.includes(a.card.key);
      const from = inBeat && beat!.from !== null ? `hand:${beat!.from}` : null;
      let donor: Actor | undefined;
      if (from && beat!.kind !== 'draw' && beat!.kind !== 'deal') for (const g of gone.values()) if (zoneKey(g.card.zone) === from) { donor = g; break; }
      if (!donor) for (const g of gone.values()) if (zoneKey(g.card.zone) === zoneKey(a.card.zone)) { donor = g; break; }
      if (donor) { gone.delete(donor.card.key); this.actors.delete(donor.card.key); this.waiting.delete(donor); this.copy(donor, a); moved.add(a); continue; }
      if (this.first && !inBeat) { this.land(a); continue; }
      const src = inBeat && (beat!.kind === 'deal' || beat!.kind === 'draw') ? 'draw' : from ?? (inBeat ? 'draw' : null);
      const box = src ? this.slots.get(src) : undefined;
      if (box) { this.putAt(a, box, src === 'draw'); moved.add(a); }
      else { this.land(a); a.alpha = 0; a.fade = { t: 0.06, jump: false }; }
    }
    for (const [k, g] of gone) {
      this.actors.delete(k); this.waiting.delete(g);
      if (beat?.kind === 'shuffle' && (g.card.zone.at === 'discard' || g.card.zone.at === 'centre')) { this.sendToPile(g); this.leaving.push(g); }
      else if (!this.first) { g.fade = { t: 0, jump: false, dead: true }; this.leaving.push(g); }
    }
    if (this.first && !beat) this.pile.set(this.left);
    if (this.first && beat) this.pile.set(prev || this.left + (beat.kind === 'deal' || beat.kind === 'draw' ? beat.cards.length : 0));
    if (!beat || (beat.kind !== 'deal' && beat.kind !== 'draw')) this.pile.to = this.left;
    this.first = false;
    if (beat) this.start(beat, moved);
    else for (const a of moved) this.release(a, this.reduced ? 'fade' : a.flying ? a.style : 'slide', 0);
  }

  private retarget(jump: boolean) {
    for (const a of this.actors.values()) {
      const moved = this.aim(a);
      if (jump) this.land(a); else if (moved) this.release(a, a.flying ? a.style : 'snap', a.delay);
    }
  }

  /** Works out where a card must rest. True if that changed. */
  private aim(a: Actor): boolean {
    const c = a.card, p = placeCard(c, this.slots, this.facts); a.place = p;
    const f = c.zone.at === 'set' ? this.facts.get(zoneKey(c.zone)) : undefined, top = f?.top === c.key; a.held = f && (top ? f.held : 0); a.rent = top && f!.full ? f!.rent : undefined;
    const old = [a.rx, a.ry, a.rz, a.rw, a.ryaw, a.rflip];
    if (!p) { a.rw = 0; return false; }
    const at = c.zone.at;
    const depth = c.index, t = THICK * p.width;
    a.rz = 0.3 + (depth + 1) * t * 1.04;
    a.rh = 0.45 + p.width * 0.0075; // card stock is never quite flat, so an edge always stands a little clear
    const [x, y] = unproject(this.o, p.x, p.y, a.rz);
    a.rx = x; a.ry = y; a.rw = p.width; a.ryaw = -p.turn; a.rflip = c.faceUp ? 0 : Math.PI;
    return [a.rx, a.ry, a.rz, a.rw, a.ryaw, a.rflip].some((v, i) => Math.abs(v - old[i]!) > 1e-4);
  }


  private copy(from: Actor, to: Actor) {
    for (const k of ['x', 'y', 'z', 'w', 'yaw', 'flip', 'tx', 'ty', 'curl', 'lx', 'ly'] as const) { to[k].x = from[k].x; to[k].v = from[k].v; to[k].to = from[k].to; }
    to.settled = false;
  }
  private putAt(a: Actor, box: { x: number; y: number; width: number; height: number; cardWidth: number }, pile: boolean) {
    const z = pile ? 0.3 + tall(this.pile.x) * PITCH * box.cardWidth + THICK * box.cardWidth : THICK * box.cardWidth + 0.3;
    const [x, y] = unproject(this.o, box.x + box.width / 2, box.y + box.height / 2, pile ? 0.3 : z);
    a.x.set(x); a.y.set(y); a.lx.set(x); a.ly.set(y); a.z.set(z); a.w.set(box.cardWidth * scaleAt(this.o, z)); a.yaw.set(0); a.flip.set(Math.PI); a.settled = false;
  }
  private sendToPile(a: Actor) {
    const box = this.slots.get('draw'); if (!box) return;
    const z = 0.3 + tall(this.left) * PITCH * box.cardWidth, [x, y] = unproject(this.o, box.x + box.width / 2, box.y + box.height / 2, 0.3);
    a.rx = x; a.ry = y; a.rz = z; a.rw = box.cardWidth; a.ryaw = 0; a.rflip = Math.PI;
    this.release(a, 'fly', 0); a.H *= 0.5; a.fade = null;
    this.after(0.42, () => { this.leaving = this.leaving.filter((l) => l !== a); });
  }

  /** The card lets go of its old place. */
  private release(a: Actor, style: Style, delay: number) {
    a.style = style; a.delay = delay; a.settled = false; a.flying = style === 'fly' || style === 'show';
    const w = a.rw || 1;
    a.dist = Math.max(1, Math.hypot(a.rx - a.x.x, a.ry - a.y.x));
    a.H = style === 'fly' ? w * (0.3 + 0.55 * clamp(a.dist / (4.5 * w), 0, 1)) : 0;
    if (style === 'fade') { a.fade = { t: 0, jump: true }; return; }
    a.lx.x = a.x.x; a.ly.x = a.y.x; a.lx.v = a.x.v; a.ly.v = a.y.v;
  }

  private land(a: Actor) {
    a.x.set(a.rx); a.y.set(a.ry); a.lx.set(a.rx); a.ly.set(a.ry); a.z.set(a.rz); a.w.set(a.rw * scaleAt(this.o, a.rz));
    a.yaw.set(a.ryaw); a.flip.set(a.rflip); a.tx.set(0); a.ty.set(0); a.curl.set(0);
    a.settled = true; a.flying = false; a.delay = 0; a.fade = null; a.alpha = 1; a.shimmer = -1; a.show = 0; a.style = 'slide';
  }

  /** Finger and lift, laid over whatever the beats are doing. */
  private applyHold() {
    for (const a of this.actors.values()) {
      const held = this.drag?.key === a.card.key;
      if (held && !a.drag) { this.dragAt = [this.drag!.x, this.drag!.y]; this.dragV = [0, 0]; a.fade = null; a.alpha = 1; }
      if (!held && a.drag) { a.x.v = a.y.v = 0; this.release(a, 'snap', 0); }
      a.drag = held;
      const up = held ? 2 : this.lifted === a.card.key || this.raised?.has(a.card.key) ? 1 : 0;
      if (up !== a.show && a.show !== 9) { a.show = up; if (a.settled) this.release(a, 'snap', 0); }
      if (held) a.settled = false;
    }
  }

  /* ---- beats ----------------------------------------------------------- */

  private after(t: number, run: () => void) { this.timers.push({ t, run }); }
  private pick(keys: readonly string[]) { return keys.map((k) => this.actors.get(k)).filter((a): a is Actor => !!a); }

  private start(b: Beat, moved: Set<Actor>) {
    this.beat = b; this.seen = b.id; this.beatT = 0; this.beatMin = 0; this.waiting.clear();
    const cast = this.pick(b.cards), rest = [...moved].filter((a) => !cast.includes(a));
    if (this.reduced) {
      for (const a of [...cast, ...rest]) if (moved.has(a) || !a.settled) this.release(a, 'fade', 0);
      this.pile.set(this.left); this.beatMin = timingOf(b, true).total;
      return;
    }
    this.wind.v += 1.6;
    const T = timingOf(b, false); // the page plays its sounds and words against these times
    for (const a of moved) a.pace = 1; for (const a of cast) a.pace = T.move ? clamp(0.46 / T.move, 0.7, 1.15) : 1;
    for (const a of rest) this.release(a, a.flying ? a.style : 'slide', 0);
    const fly = (gap: number, boost = 1, cap = Infinity) => {
      const step = Math.min(gap, cap / Math.max(1, cast.length));
      cast.forEach((a, i) => { if (a.settled && !moved.has(a)) return; this.release(a, 'fly', i * step); a.H *= boost; this.waiting.add(a); });
      return step;
    };
    switch (b.kind) {
      case 'deal': case 'draw': {
        if (b.kind === 'deal') this.bell.v += 5.2;
        const start = Math.max(this.pile.x, this.left + cast.length), step = T.gap;
        // Every card starts on the pile, also when a new round deals cards that were lying about.
        cast.forEach((a, i) => { this.pile.x = start - i; const box = this.slots.get('draw'); if (box) { this.putAt(a, box, true); a.inPile = true; moved.add(a); } });
        this.pile.x = start;
        fly(step, b.kind === 'deal' ? 0.8 : 1);
        cast.forEach((_, i) => this.after(i * step, () => { this.pile.to = this.pile.x = Math.max(this.left, start - i - 1); }));
        this.after(cast.length * step + 0.02, () => { this.pile.to = this.left; });
        break;
      }
      case 'play': fly(T.gap); break;
      case 'pay': {
        fly(T.gap);
        const a = b.from === null ? null : this.spot('bank', b.from), z = b.to === null ? null : this.spot('bank', b.to);
        if (a && z) {
          const n = clamp(Math.round((b.amount ?? cast.length) * 0.7) + 1, 2, 6);
          for (let i = 0; i < n; i++) this.toss(a, z, i, n);
          this.beatMin = 0.45 + n * 0.035 + 0.12;
        }
        break;
      }
      case 'steal': case 'swap': {
        fly(T.gap, 1.7);
        cast.forEach((a, i) => { if (b.kind === 'swap' && i % 2) a.H *= 0.45; });
        this.beatMin = 0.6;
        const who = b.to === null ? null : this.scene!.seats.find((s) => s.seat === b.to), last = cast.at(-1);
        if (who && last?.place && b.kind === 'steal') {
          const p = last.place;
          this.after(0.4, () => this.write(who.name, p.x, p.y + p.width * ASPECT * 0.5 + p.width * 0.26, clamp(p.width * 0.3, 13, 26), 0, 0.4));
        }
        break;
      }
      case 'nahi': {
        for (const a of cast) { this.release(a, 'snap', 0); a.z.v += 620; this.waiting.add(a); }
        this.after(0.11, () => { this.dim.to = 0.06; });
        this.after(0.23, () => { this.dim.to = 0; });
        this.beatMin = 0.24;
        break;
      }
      case 'setComplete': {
        fly(0.03);
        const set = cast.length ? cast : [...this.actors.values()].filter((a) => a.card.zone.at === 'set' && a.card.zone.group === b.group && a.card.zone.seat === b.to);
        const last = set.reduce<Actor | null>((m, a) => (!m || a.card.index > m.card.index ? a : m), null);
        if (last?.place) {
          const p = last.place;
          this.stampAt = { x: p.x, y: p.y, w: clamp(p.width * 0.44, 20, 52), top: last.rz };
          // The last card has to be down before it can be stamped.
          const t = set.some((a) => !a.settled) ? 0.3 : 0;
          this.stampZ.tune(760, 46); this.stampZ.x = this.stampZ.to = 420; this.stampZ.v = 0; this.after(t, () => { this.stampZ.x = 230; this.stampZ.to = 0; });
          this.after(t + 0.2, () => { for (const a of set) { if (a.settled) this.release(a, 'snap', 0); a.z.v += 46 + a.card.index * 14; } });
          this.after(t + 0.25, () => { this.stampZ.tune(170, 24).to = 420; });
          set.forEach((a) => this.after(t + 0.27 + a.card.index * 0.04, () => { a.shimmer = 0; this.active = true; }));
          this.beatMin = t + 0.5;
        }
        break;
      }
      case 'shuffle': {
        this.after(0.2, () => { this.pile.to = this.left; this.pileSplit.v = 9; });
        this.beatMin = 0.75;
        break;
      }
      case 'turn': {
        if (this.scene!.seats.find((s) => s.seat === b.to)?.place === 0) { this.pileLift.v = 190; this.beatMin = 0.3; }
        break;
      }
      case 'win': {
        const seat = b.to ?? b.from, mine = [...this.actors.values()].filter((a) => a.card.zone.at === 'set' && a.card.zone.seat === seat), whole = mine.filter((a) => this.facts.get(zoneKey(a.card.zone))?.full), sets = whole.length ? whole : mine;
        const order = [...new Set(sets.map((a) => zoneKey(a.card.zone)))];
        for (const a of sets) {
          const at = order.indexOf(zoneKey(a.card.zone)) * 0.11;
          this.after(at, () => { a.show = 9; this.release(a, 'show', 0); this.active = true; });
          this.after(1.12 + at * 0.5, () => { a.show = 0; this.release(a, 'snap', 0); this.applyHold(); });
        }
        // The other hands turn over one after another, because their cards now have faces.
        rest.sort((p, q) => p.rx - q.rx).forEach((a, i) => { if (Math.abs(a.flip.x - a.rflip) > 1) { this.release(a, 'fly', 0.12 + i * 0.025); a.H = Math.max(a.H, a.rw * 0.4); } });
        const who = this.scene!.seats.find((s) => s.seat === seat), at = this.slots.get('name');
        // Only where the page has kept a place for it. The page's own words say who won in any case.
        if (who && at) this.write(who.name, at.x + at.width / 2, at.y + at.height / 2, clamp(Math.min(at.height * 0.7, at.width / ([...who.name].length * 0.62)), 16, 96), 0.04, 1.6);
        this.beatMin = 1.6;
        break;
      }
    }
    this.beatMin = Math.max(this.beatMin, T.total);
  }

  private spot(at: string, seat: number): [number, number] | null {
    const b = this.slots.get(`${at}:${seat}`) ?? this.slots.get(`hand:${seat}`);
    return b ? [b.x + b.width / 2 - this.o.width / 2, this.o.height / 2 - b.y - b.height / 2] : null;
  }
  /** A real throw: launched so that gravity brings it down on the bank after 450 ms. */
  private toss(a: [number, number], b: [number, number], i: number, n: number) {
    const T = 0.45, g = 2600, s = i + this.seen * 7, r = clamp(this.o.width * 0.011, 7, 11), j = (k: number, d: number) => (hash(s, k) - 0.5) * d;
    const tx = b[0] + j(1, r * 5), ty = b[1] + j(2, r * 4), x = a[0] + j(3, r * 3), y = a[1] + j(4, r * 3);
    this.coins.push({ x, y, z: 4, r, spin: j(5, 6), rx: 0, ry: 0, alpha: 1, vx: (tx - x) / T, vy: (ty - y) / T, vz: (g * T) / 2, wait: i * 0.035 + (n > 4 ? 0 : 0.02), rest: 0, floor: 1.2 + i * 0.4, vs: 7 + j(6, 6) });
  }
  private write(text: string, sx: number, sy: number, size: number, per: number, hold: number) {
    const [x, y] = unproject(this.o, sx, sy, 0);
    this.inks.push({ text, x, y, size, shown: per ? 0 : 1, alpha: per ? 1 : 0, id: this.seen * 10 + this.inks.length, age: 0, hold, per }); this.active = true;
  }
  private endBeat() { const b = this.beat; if (!b) return; this.beat = null; this.waiting.clear(); this.done(b.id); }

  /* ---- time ------------------------------------------------------------ */

  /** Advances by `dt` seconds. Returns false once everything lies still. */
  step(dt: number): boolean {
    if (!this.scene) return false;
    if (this.drag) {
      const k = 1 - Math.exp(-dt * 14), d = Math.max(dt, 1e-3);
      this.dragV = [this.dragV[0]! + ((this.drag.x - this.dragAt[0]!) / d - this.dragV[0]!) * k, this.dragV[1]! + ((this.drag.y - this.dragAt[1]!) / d - this.dragV[1]!) * k];
      this.dragAt = [this.drag.x, this.drag.y];
    }
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    let busy = false;
    for (let i = 0; i < n; i++) busy = this.tick(h);
    if (this.beat && this.beatT >= this.beatMin && (![...this.waiting].some((a) => !this.near(a)) || this.beatT > this.beatMin + 4)) { this.endBeat(); busy = true; }
    this.active = busy;
    return busy;
  }
  private near(a: Actor) { return a.settled || (a.delay <= 0 && !a.fade && Math.hypot(a.x.x - a.rx, a.y.x - a.ry) < 1.2 && a.z.x - a.rz < 1.5 && Math.abs(a.flip.x - a.rflip) < 0.06); }

  private tick(dt: number): boolean {
    this.clock += dt; this.beatT += dt;
    for (const t of this.timers) t.t -= dt;
    const due = this.timers.filter((t) => t.t <= 0);
    if (due.length) { this.timers = this.timers.filter((t) => t.t > 0); for (const t of due) t.run(); }
    let busy = this.timers.length > 0 || !!this.beat;
    for (const a of this.actors.values()) if (!a.settled || a.fade || a.shimmer >= 0 || a.drag) { this.move(a, dt); busy ||= !a.settled || !!a.fade || a.shimmer >= 0; }
    for (const a of this.leaving) { this.move(a, dt); busy = true; }
    this.leaving = this.leaving.filter((a) => !(a.fade?.dead && a.alpha <= 0));
    for (const s of [this.pile, this.pileLift, this.pileSplit, this.dim, this.bell]) { s.step(dt); if (!s.snap(s === this.pile || s === this.pileLift ? 0.02 : 0.002)) busy = true; }
    if (this.pileLift.x < 0) { this.pileLift.x = 0; this.pileLift.v *= -0.15; }
    if (this.stampAt) {
      this.stampZ.step(dt); busy = true;
      if (this.stampZ.x < 0) { this.stampZ.x = 0; this.stampZ.v *= -0.12; }
      if (this.stampZ.to > 0 && this.stampZ.k < 200 && this.stampZ.x > 330) this.stampAt = null;
    }
    this.coins = this.coins.filter((c) => this.fall(c, dt)); busy ||= this.coins.length > 0;
    this.inks = this.inks.filter((k) => {
      k.age += dt;
      if (k.per) k.shown = Math.min([...k.text].length, Math.floor(k.age / k.per) + 1) / [...k.text].length;
      const inn = k.per ? 1 : smooth(k.age / 0.05), out = 1 - smooth((k.age - k.hold) / 0.18);
      k.alpha = inn * out; return k.age < k.hold + 0.18;
    });
    busy ||= this.inks.length > 0;
    // The air moves only while something on the table does, then dies down over a second or so.
    this.wind.to = busy && !this.reduced ? 1 : 0; this.wind.step(dt);
    return !this.wind.snap(0.004) || busy;
  }

  private fall(c: CoinBody, dt: number): boolean {
    if ((c.wait -= dt) > 0) return true;
    c.vz -= 2600 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.spin += c.vs * dt;
    if (c.z < c.floor && c.vz < 0) { c.z = c.floor; c.vz *= c.vz < -90 ? -0.26 : 0; c.vx *= 0.34; c.vy *= 0.34; c.vs *= 0.5; }
    const air = clamp((c.z - c.floor) / 30, 0, 1), down = c.z <= c.floor + 0.01;
    c.rx += (c.vs * 1.1 * air) * dt; c.ry += (c.vs * 0.7 * air) * dt;
    const flat = Math.exp(-dt * (air < 0.6 ? 34 : 0)); // lies down flat as it reaches the cloth
    c.rx = Math.round(c.rx / Math.PI) * Math.PI + (c.rx - Math.round(c.rx / Math.PI) * Math.PI) * flat;
    c.ry = Math.round(c.ry / Math.PI) * Math.PI + (c.ry - Math.round(c.ry / Math.PI) * Math.PI) * flat;
    if (down) { const f = Math.exp(-dt * 16); c.vx *= f; c.vy *= f; c.vs *= f; c.rest += dt; }
    c.alpha = 1 - smooth((c.rest - 0.34) / 0.16);
    return c.rest < 0.5;
  }

  private move(a: Actor, dt: number) {
    if (a.fade) {
      // Reduced motion, or a card with nowhere to go: 60 ms out, move, 60 ms in.
      const f = a.fade, before = f.t; f.t += dt;
      if (f.jump && before < 0.06 && f.t >= 0.06) { const t = f.t; this.land(a); a.settled = false; a.fade = { t, jump: true }; }
      const t = a.fade!.t;
      a.alpha = f.dead ? 1 - clamp(t / 0.12, 0, 1) : Math.abs(clamp(t / 0.12, 0, 1) * 2 - 1);
      if (t >= 0.12 && !f.dead) { a.fade = null; a.alpha = 1; a.settled = true; }
      return;
    }
    if (a.shimmer >= 0) { a.shimmer += dt / 0.42; if (a.shimmer > 1) a.shimmer = -1; }
    if (a.settled && !a.drag) return;
    if (a.delay > 0) { a.delay -= dt; return; }
    const o = this.o, w = a.rw || 1;
    let zTo = a.rz, wTo = a.rw, txTo = 0, tyTo = 0, yawTo = a.ryaw, curlTo = 0, gx = a.rx, gy = a.ry;

    if (a.drag) {
      zTo = a.rz + w * 0.46; wTo = a.rw * 1.06; yawTo = 0;
      const lean = 8 * DEG;
      tyTo = clamp(this.dragV[0]! / 900, -1, 1) * lean; txTo = clamp(this.dragV[1]! / 900, -1, 1) * lean;
      curlTo = clamp(Math.hypot(this.dragV[0]!, this.dragV[1]!) / 3000, 0, 1) * 0.045; this.bendAlong(a, this.dragV[0]!, -this.dragV[1]!);
    } else {
      const left = Math.hypot(a.rx - a.x.x, a.ry - a.y.x);
      if (a.show === 1 && a.place) { zTo = a.rz + w * 0.24; wTo *= 1.06; [gx, gy] = unproject(o, a.place.x, a.place.y - w * 0.1, zTo); }
      if (a.show === 9 && a.place) {
        // Turned to face whoever is looking: the card's normal points at the eye.
        // A set turns as one packet, so its cards share one tilt and never cut through each other.
        const box = this.slots.get(zoneKey(a.card.zone)), of = hashKey(zoneKey(a.card.zone)), t = this.clock * 1.6 + of * 40;
        zTo = a.rz + w * 0.85; wTo *= 1.1; [gx, gy] = unproject(o, a.place.x, a.place.y, zTo); const mid = box ? unproject(o, box.x + box.width / 2, a.place.y, zTo)[0] : gx;
        txTo = Math.atan2(o.S + gy, o.D - zTo) * 0.8 + noise(t, of) * 0.02; tyTo = Math.atan2(-mid, o.D - zTo) + noise(t, of + 9) * 0.02; yawTo *= 0.4;
        zTo += Math.tan(tyTo) * (mid - gx) + a.card.index * w * 0.012;
      }
      if (a.style === 'fly') {
        const near = smooth(left / (0.5 * a.dist)), speed = Math.hypot(a.x.v, a.y.v);
        zTo += a.H * near; wTo *= 1 + 0.04 * near;
        tyTo = clamp(a.x.v / 2600, -1, 1) * 15 * DEG * near; txTo = clamp(-a.y.v / 2600, -1, 1) * 15 * DEG * near;
        yawTo += noise(this.clock * 3.1, a.seed) * 5 * DEG * near;
        curlTo = clamp(speed / 2400, 0, 1) * 0.075 * near; this.bendAlong(a, a.x.v, a.y.v);
      }
    }
    if (a.style === 'fly' && !a.drag) {
      const q = a.pace, q2 = q * q; a.lx.tune(420 * q2, 41 * q); a.ly.tune(420 * q2, 41 * q); a.lx.to = gx; a.ly.to = gy; a.lx.step(dt); a.ly.step(dt);
      a.x.tune(560 * q2, 42 * q); a.y.tune(560 * q2, 42 * q); a.x.to = a.lx.x; a.y.to = a.ly.x;
    } else { a.x.tune(320, 28); a.y.tune(320, 28); a.x.to = gx; a.y.to = gy; }
    const half = Math.hypot(a.rx - a.x.x, a.ry - a.y.x) < a.dist * 0.72;
    const wait = a.rflip === 0 && a.flip.x > 2 && !!a.card.card && !this.faceReady({ card: a.card.card, as: a.card.as, px: a.rw, held: a.held, rent: a.rent });
    // It waits for its picture, but never for long: a slow or failed picture must not hold up the game.
    a.waited = wait ? a.waited + dt : 0; const blank = wait && a.waited < 0.9;
    a.flip.to = (a.style === 'fly' && !half) || blank ? a.flip.x : a.rflip;
    a.z.to = zTo; a.w.to = wTo * scaleAt(o, a.z.x); a.yaw.to = yawTo; a.tx.to = txTo; a.ty.to = tyTo; a.curl.to = curlTo;
    for (const s of [a.x, a.y, a.z, a.w, a.yaw, a.flip, a.tx, a.ty, a.curl]) s.step(dt);
    if (a.z.x < a.rz) { a.z.x = a.rz; if (a.z.v < 0) a.z.v *= -0.12; }
    if (a.drag) { const [x, y] = unproject(o, this.drag!.x, this.drag!.y, this.top(a)); a.x.set(x); a.y.set(y); a.lx.set(x); a.ly.set(y); return; }
    if (a.show || a.style === 'show') { if (a.show === 9) return; }
    const eps = 0.04;
    const still = a.x.still(eps) && a.y.still(eps) && (a.style !== 'fly' || (a.lx.still(eps) && a.ly.still(eps))) && a.z.still(eps) && a.w.still(eps)
      && [a.yaw, a.flip, a.tx, a.ty, a.curl].every((s) => s.still(0.0015));
    if (!still || blank) return;
    if (a.show === 1) { a.x.set(gx); a.y.set(gy); a.z.set(zTo); a.w.set(wTo * scaleAt(o, zTo)); a.settled = true; a.flying = false; for (const [s, v] of [[a.yaw, yawTo], [a.tx, 0], [a.ty, 0], [a.curl, 0], [a.flip, a.rflip]] as const) s.set(v); }
    else { const sh = a.shimmer; this.land(a); a.shimmer = sh; }
  }
  private bendAlong(a: Actor, vx: number, vy: number) {
    const s = Math.hypot(vx, vy); if (s < 60) return;
    const c = Math.cos(-a.yaw.x), n = Math.sin(-a.yaw.x), f = Math.cos(a.flip.x) < 0 ? -1 : 1;
    a.cdx = ((vx * c - vy * n) / s) * f; a.cdy = (vx * n + vy * c) / s;
  }
  /** Raised enough that a turning, leaning or bending card never cuts into the table. */
  private top(a: Actor) {
    const w = a.w.x;
    return a.z.x + (Math.abs(Math.sin(a.flip.x)) * 0.5 + Math.abs(Math.sin(a.ty.x)) * 0.5 + Math.abs(Math.sin(a.tx.x)) * 0.7 + Math.max(0, -a.curl.x) * 0.5) * w;
  }

  /* ---- what to draw ---------------------------------------------------- */

  frame(): Frame {
    const cards: Pose[] = [];
    const draw = this.slots.get('draw'), n = Math.round(this.pile.x);
    if (draw && n > 0) {
      const w = draw.cardWidth, slabs = Math.min(n, 9), lift = this.pileLift.x, split = this.pileSplit.x;
      for (let i = 0; i < slabs; i++) {
        const last = i === slabs - 1, from = Math.round((n * i) / slabs), to = Math.round((n * (i + 1)) / slabs);
        const zTop = 0.3 + tall(to) * PITCH * w + (last ? lift : 0), mid = 0.3 + tall(this.pile.x) * PITCH * w;
        const [x, y] = unproject(this.o, draw.x + draw.width / 2, draw.y + draw.height / 2, 0.3 + (last ? lift : 0));
        const j = (k: number, d: number) => (last ? 0 : (hash(i + 3, k) - 0.5) * d);
        const side = (i % 2 ? 1 : -1) * split;
        cards.push({ key: `pile${i}`, card: null, as: undefined, x: x + j(1, w * 0.016) + side * w * 0.55, y: y + j(2, w * 0.014), z: zTop + Math.abs(split) * w * 0.1, w: w * scaleAt(this.o, mid + (last ? lift : 0)),
          yaw: j(3, 0.014) + side * 0.12, flip: Math.PI, tx: 0, ty: 0, curl: 0, cdx: 0, cdy: 1, alpha: 1, shimmer: -1, h: i ? 0 : 0.3, stack: Math.max(1, (tall(to) - tall(from)) * PITCH / THICK), shade: 1, px: w });
      }
    }
    for (const a of [...this.actors.values(), ...this.leaving]) {
      if (!a.rw || a.alpha <= 0) continue;
      if (a.inPile) { if (a.delay > 0) continue; a.inPile = false; } // still one of the pile
      const z = this.top(a);
      const pose: Pose = { key: a.card.key, card: a.card.card, as: a.card.as, x: a.x.x, y: a.y.x, z, w: a.w.x, yaw: a.yaw.x, flip: a.flip.x, tx: a.tx.x, ty: a.ty.x,
        curl: a.curl.x, cdx: a.cdx, cdy: a.cdy, alpha: a.alpha, shimmer: a.shimmer, h: Math.max(a.rh, a.settled && !a.show ? a.rh : z - THICK * a.w.x), stack: 1, shade: a.fade?.dead || a.show !== 9 ? 1 : 0.6, px: a.rw, held: a.held, rent: a.rent };
      if (this.leaving.includes(a) && !a.fade) pose.shade = 1 / this.leaving.length; // a packet of cards casts one shadow
      cards.push(pose);
    }
    cards.sort((p, q) => p.z - q.z);
    const st = this.stampAt;
    return {
      cards, coins: this.coins.filter((c) => c.wait <= 0), inks: this.inks, dim: this.dim.x, bell: this.bell.x, wind: this.wind.x,
      stamp: st && this.stampZ.x < 400 ? (() => { const z = st.top + this.stampZ.x, [x, y] = unproject(this.o, st.x, st.y, st.top); return { x, y, z, w: st.w }; })() : null,
    };
  }
  /** Where each card's face is drawn, in pixels. For the alignment test. */
  drawnAt() {
    return new Map([...this.actors.values()].map((a) => { const [x, y] = project(this.o, a.x.x, a.y.x, a.z.x); return [a.card.key, { x, y, width: a.w.x / scaleAt(this.o, a.z.x), turn: -a.yaw.x, settled: a.settled }] as const; }));
  }
}
