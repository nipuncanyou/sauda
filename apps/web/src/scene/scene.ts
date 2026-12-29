import { type CardId, type Group, type StateView } from '@sauda/contracts';
import { isBuilding, isHidden, type Queue } from './queue.js';
import { zoneKey, type Scene, type SceneCard, type Zone } from './types.js';

/** The table as it looks right now: the final state, less what the queue has not shown yet. */
export function sceneOf(view: StateView, queue: Queue): Scene {
  const shown = new Map(queue.settled);
  // Later beats first, so the earliest unshown move decides where a card still lies.
  for (const b of queue.waiting.toReversed()) for (const m of b.moves) shown.set(m.key, m.from);
  if (queue.current) {
    for (const m of queue.current.moves) shown.set(m.key, m.to);
    for (const b of queue.waiting.toReversed()) for (const m of b.moves) shown.set(m.key, m.from);
  }

  const wildAs = new Map<CardId, Group>();
  const order = new Map<string, number>();
  let n = 0;
  for (const id of view.hand) order.set(id, n++);
  for (const p of view.players) {
    for (const id of p.hand ?? view.reveal?.hands[p.seat] ?? []) if (!order.has(id)) order.set(id, n++);
    for (const id of p.bank) order.set(id, n++);
    for (const s of p.sets) for (const id of s.cards) { order.set(id, n++); wildAs.set(id, s.group); }
  }
  queue.seen.forEach((id) => { if (!order.has(id)) order.set(id, n++); });
  queue.centre.forEach((id) => { if (!order.has(id)) order.set(id, n++); });

  const zones = new Map<string, { zone: Zone; keys: SceneCard['key'][] }>();
  for (const [key, zone] of shown) {
    const k = zoneKey(zone);
    const z = zones.get(k);
    if (z) z.keys.push(key); else zones.set(k, { zone, keys: [key] });
  }

  const cards: SceneCard[] = [];
  for (const { zone, keys } of zones.values()) {
    const rank = (k: string) => (isHidden(k) ? Number(k.replace(/\D+\d*:|\D/g, '')) - 1e6 : (isBuilding(k) ? 1e5 : 0) + (order.get(k) ?? 1e4));
    keys.sort((a, b) => rank(a) - rank(b));
    keys.forEach((key, index) => {
      const known = !isHidden(key);
      const open = view.reveal !== null || !('seat' in zone) || zone.seat === view.you;
      // Hands everyone may see are read in the sheet, at a size that can be read. On the table they are backs.
      const faceUp = known && zone.at !== 'draw' && (zone.at === 'hand' ? open : zone.at === 'bank' ? open || !view.config.closedBanks : true);
      const as = zone.at === 'set' ? zone.group : wildAs.get(key);
      cards.push({ key, card: known && faceUp ? key : null, zone, index, of: keys.length, faceUp, ...(as && zone.at === 'set' ? { as } : {}) });
    });
  }

  const seats = view.players.length;
  const { current } = queue;
  return {
    cards,
    drawCount: view.drawCount,
    seats: view.players.map((p) => ({
      seat: p.seat, name: p.name, place: (p.seat - view.you + seats) % seats,
      active: p.seat === view.turn.seat && view.phase !== 'over', away: !p.connected,
    })),
    beat: current && { id: current.id, kind: current.kind, cards: current.cards, from: current.from, to: current.to, ...(current.group ? { group: current.group } : {}), ...(current.amount !== undefined ? { amount: current.amount } : {}) },
  };
}
