import { card, type CardId, type GameEvent, type StateView } from '@sauda/contracts';
import { zoneKey, type Beat, type SceneCard, type Zone } from './types.js';

type Key = SceneCard['key'];
export interface Move { key: Key; from: Zone; to: Zone }
export interface QueuedBeat extends Beat { moves: Move[]; /** The fact behind the beat, for the line of text that goes with it. */ event: GameEvent | null }

/**
 * What still has to be shown. The view is always the final truth; this only says which cards have
 * not been seen to move yet. Everything here is a pure function of views and events.
 */
export interface Queue {
  nextId: number;
  current: QueuedBeat | null;
  waiting: QueuedBeat[];
  /** Where each card rests once every beat has been shown. */
  settled: ReadonlyMap<Key, Zone>;
  /** Played cards still in the middle, oldest first. */
  centre: readonly CardId[];
  /** The last few cards known to be on the discard pile, top last. */
  seen: readonly CardId[];
}

/** Time to read what someone else did, after the cards have stopped. Your own play skips it. */
const HOLD: Partial<Record<Beat['kind'], number>> = { draw: 0.5, play: 1.3, pay: 1.3, steal: 1.6, swap: 1.6, nahi: 1.3, setComplete: 0.7, shuffle: 0.6 };

export const EMPTY_QUEUE: Queue = { nextId: 1, current: null, waiting: [], settled: new Map(), centre: [], seen: [] };

const DISCARD: Zone = { at: 'discard' };
const DRAW: Zone = { at: 'draw' };
const CENTRE: Zone = { at: 'centre' };
export const handKey = (seat: number, i: number): Key => `hidden:h${seat}:${i}`;
export const bankKey = (seat: number, i: number): Key => `hidden:b${seat}:${i}`;
export const drawKey = (i: number): Key => `hidden:d${i}`;
export const isHidden = (key: string): boolean => key.startsWith('hidden:');

/** Every card the view shows, and where it rests. */
export function restingPlaces(view: StateView, centre: readonly CardId[]): Map<Key, Zone> {
  const at = new Map<Key, Zone>();
  for (let i = 0; i < view.drawCount; i++) at.set(drawKey(i), DRAW);
  if (view.discardTop && !centre.includes(view.discardTop)) at.set(view.discardTop, DISCARD);
  for (const p of view.players) {
    const hand: Zone = { at: 'hand', seat: p.seat };
    const known = p.seat === view.you ? view.hand : view.reveal?.hands[p.seat] ?? p.hand;
    if (known) for (const id of known) at.set(id, hand);
    else for (let i = 0; i < p.handCount; i++) at.set(handKey(p.seat, i), hand);
    for (const id of p.bank) at.set(id, { at: 'bank', seat: p.seat });
    // A closed bank is a count.
    for (let i = p.bank.length; i < p.bankCount; i++) at.set(bankKey(p.seat, i), { at: 'bank', seat: p.seat });
    for (const s of p.sets) {
      const zone: Zone = { at: 'set', seat: p.seat, setId: s.id, group: s.group };
      for (const id of s.cards) at.set(id, zone);
      if (s.house) at.set(s.house, zone);
      if (s.hotel) at.set(s.hotel, zone);
    }
  }
  for (const id of centre) at.set(id, CENTRE);
  return at;
}

/** A queue with nothing to show, for a first look at a game or after a gap. */
export function settle(view: StateView, nextId = 1): Queue {
  const centre = view.pending ? view.pending.cards : [];
  return { ...EMPTY_QUEUE, nextId, centre, seen: view.discardTop && !centre.includes(view.discardTop) ? [view.discardTop] : [], settled: restingPlaces(view, centre) };
}

/** Adds the beats for one update. */
export function enqueue(q: Queue, view: StateView, events: readonly GameEvent[]): Queue {
  if (q.settled.size === 0 && events[0]?.type !== 'dealt') return settle(view, q.nextId);
  const where = new Map(q.settled);
  const beats: QueuedBeat[] = [];
  let { nextId } = q;
  let centre = [...q.centre];
  let seen = [...q.seen];
  const hiddenAt = (at: 'hand' | 'bank') => new Map(view.players.map((p) => [p.seat, [...where].filter(([k, z]) => isHidden(k) && z.at === at && z.seat === p.seat).length]));
  const counts = hiddenAt('hand');
  const banks = hiddenAt('bank');
  const open = view.config.openHands;

  const setZone = (seat: number, id: CardId, group?: Beat['group']): Zone => {
    for (const s of view.players[seat]!.sets) if (s.cards.includes(id) || s.house === id || s.hotel === id) return { at: 'set', seat, setId: s.id, group: s.group };
    const other = view.players[seat]!.sets.find((s) => s.group === group);
    return other ? { at: 'set', seat, setId: other.id, group: other.group } : { at: 'bank', seat };
  };
  const landing = (seat: number, id: CardId): Zone => (view.players[seat]!.sets.some((s) => s.cards.includes(id)) ? setZone(seat, id) : { at: 'bank', seat });

  function beat(kind: Beat['kind'], event: GameEvent | null, from: number | null, to: number | null, moves: [Key, Zone][], more: Partial<Beat> = {}): QueuedBeat {
    const b: QueuedBeat = {
      id: nextId++, kind, from, to, event, cards: moves.map(([k]) => k), ...more,
      moves: moves.map(([key, zone]) => ({ key, from: where.get(key) ?? DRAW, to: zone })),
      ...(event && 'seat' in event && event.seat !== view.you && HOLD[kind] ? { hold: HOLD[kind] } : {}),
    };
    for (const [key, zone] of moves) where.set(key, zone);
    beats.push(b);
    return b;
  }
  /** A card leaves a hand. Someone else's was a nameless back until now. */
  const outOfHand = (seat: number, id: CardId) => {
    if (where.get(id)?.at === 'hand') return;
    const n = (counts.get(seat) ?? 0) - 1;
    counts.set(seat, n);
    where.delete(handKey(seat, n));
    where.set(id, { at: 'hand', seat });
  };
  /** Paying out of a closed bank turns the card over. */
  const outOfBank = (seat: number, id: CardId) => {
    if (where.has(id)) return;
    const n = (banks.get(seat) ?? 0) - 1;
    banks.set(seat, n);
    where.delete(bankKey(seat, n));
    where.set(id, { at: 'bank', seat });
  };
  const clearCentre = () => {
    if (!centre.length) return;
    beat('play', null, null, null, centre.map((id) => [id, DISCARD]));
    seen = [...seen, ...centre].slice(-4);
    centre = [];
  };
  let pile = [...where.values()].filter((z) => z.at === 'draw').length;
  const deal = (seat: number, ids: readonly CardId[], count: number): [Key, Zone][] => Array.from({ length: count }, (_, i): [Key, Zone] => {
    if (pile > 0) where.delete(drawKey(--pile));
    let key: Key;
    if (seat === view.you || open) key = ids[i]!;
    else { const n = counts.get(seat) ?? 0; counts.set(seat, n + 1); key = handKey(seat, n); }
    where.set(key, DRAW);
    return [key, { at: 'hand', seat }];
  });

  for (const e of events) {
    switch (e.type) {
      case 'dealt': {
        if (events.length > 2) return settle(view, nextId);
        where.clear(); centre = []; seen = [];
        beats.length = 0;
        counts.clear(); banks.clear();
        pile = view.drawCount + e.seats.length * e.perPlayer;
        for (let i = 0; i < pile; i++) where.set(drawKey(i), DRAW);
        const moves: [Key, Zone][] = [];
        for (let r = 0; r < e.perPlayer; r++) for (const s of e.seats) moves.push(...deal(s, [(s === view.you ? view.hand : view.players[s]!.hand)?.[r] ?? ''], 1));
        beat('deal', e, null, null, moves);
        break;
      }
      case 'turnStarted': clearCentre(); beat('turn', e, null, e.seat, []); break;
      case 'drew': clearCentre(); beat('draw', e, null, e.seat, deal(e.seat, e.cards, e.count)); break;
      case 'reshuffled': {
        for (const [k, z] of [...where]) if (z.at === 'discard') where.delete(k);
        // Cards still in the middle went back into the pile with the rest.
        for (const id of centre) where.delete(id);
        centre = []; seen = [];
        for (let i = 0; i < e.count; i++) where.set(drawKey(i), DRAW);
        pile = e.count;
        beat('shuffle', e, null, null, []);
        break;
      }
      case 'banked': {
        clearCentre();
        let key: Key;
        if (e.card) { outOfHand(e.seat, e.card); key = e.card; } else {
          const h = (counts.get(e.seat) ?? 1) - 1;
          counts.set(e.seat, h);
          where.delete(handKey(e.seat, h));
          const b = banks.get(e.seat) ?? 0;
          banks.set(e.seat, b + 1);
          key = bankKey(e.seat, b);
          where.set(key, { at: 'hand', seat: e.seat });
        }
        beat('play', e, e.seat, e.seat, [[key, { at: 'bank', seat: e.seat }]]);
        break;
      }
      case 'laidProperty': clearCentre(); outOfHand(e.seat, e.card); beat('play', e, e.seat, e.seat, [[e.card, setZone(e.seat, e.card, e.group)]], { group: e.group }); break;
      case 'movedWild': beat('play', e, e.seat, e.seat, [[e.card, setZone(e.seat, e.card, e.to)]], { group: e.to }); break;
      case 'built': clearCentre(); outOfHand(e.seat, e.card); beat('play', e, e.seat, e.seat, [[e.card, setZone(e.seat, e.card)]]); break;
      case 'movedBuildings': {
        const set = view.players[e.seat]!.sets.find((s) => s.id === e.toSet);
        beat('play', e, e.seat, e.seat, set ? [set.house, set.hotel].filter((id) => id !== null).map((id): [Key, Zone] => [id, { at: 'set', seat: e.seat, setId: set.id, group: set.group }]) : []);
        break;
      }
      case 'playedAction': {
        clearCentre();
        e.cards.forEach((id) => outOfHand(e.seat, id));
        centre = [...e.cards];
        beat('play', e, e.seat, e.targets.length === 1 ? e.targets[0]! : null, e.cards.map((id): [Key, Zone] => [id, CENTRE]), e.group ? { group: e.group } : {});
        break;
      }
      case 'nahi':
        outOfHand(e.seat, e.card);
        centre = [...centre, e.card];
        beat('nahi', e, e.seat, e.against, [[e.card, CENTRE]]);
        break;
      case 'paid':
        e.cards.forEach((id) => outOfBank(e.seat, id));
        if (e.cards.length) beat('pay', e, e.seat, e.to, e.cards.map((id): [Key, Zone] => [id, landing(e.to, id)]), { amount: e.total });
        break;
      case 'stole': beat('steal', e, e.from, e.seat, [[e.card, setZone(e.seat, e.card)]]); break;
      case 'swapped': beat('swap', e, e.with, e.seat, [[e.took, setZone(e.seat, e.took)], [e.gave, setZone(e.with, e.gave)]]); break;
      case 'tookSet': beat('steal', e, e.from, e.seat, e.cards.map((id): [Key, Zone] => [id, setZone(e.seat, id, e.group)]), { group: e.group }); break;
      case 'setCompleted': beat('setComplete', e, e.seat, e.seat, [], { group: e.group }); break;
      case 'discarded':
        clearCentre();
        e.cards.forEach((id) => outOfHand(e.seat, id));
        beat('play', e, e.seat, null, e.cards.map((id): [Key, Zone] => [id, DISCARD]));
        seen = [...seen, ...e.cards].slice(-4);
        break;
      case 'won': beat('win', e, e.seat, e.seat, []); break;
      default: break; // charged, accepted, cancelled, setBroken, extended, turnEnded, connection: words, not movement
    }
  }
  if (!view.pending && !view.reveal) clearCentre();

  // Whatever the events did not say, such as part sets merging, moves with the last beat.
  const settled = restingPlaces(view, centre);
  for (const id of seen) if (!settled.has(id)) settled.set(id, DISCARD);
  const last = beats.findLast((b) => b.kind !== 'turn') ?? beats.at(-1);
  if (last) {
    for (const [key, to] of settled) {
      const from = where.get(key);
      if (from && zoneKey(from) !== zoneKey(to) && !isHidden(key)) { last.moves.push({ key, from, to }); }
    }
  }
  return start({ nextId, current: q.current, waiting: [...q.waiting, ...beats], settled, centre, seen });
}

/** Puts the next beat on, if nothing is showing. */
function start(q: Queue): Queue {
  if (q.current || !q.waiting.length) return q;
  const [current, ...waiting] = q.waiting;
  return { ...q, current: current!, waiting };
}
export const beatDone = (q: Queue, id: number): Queue => (q.current?.id === id ? start({ ...q, current: null }) : q);
/** Jump to the truth. Any answer or play of your own does this. */
export const skip = (q: Queue): Queue => (q.current || q.waiting.length ? { ...q, current: null, waiting: [] } : q);

export const isBuilding = (id: CardId | null): boolean => {
  const c = id ? card(id) : null;
  return c?.kind === 'action' && (c.action === 'makan' || c.action === 'hotel');
};
