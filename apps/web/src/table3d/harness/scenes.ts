import { DECK, GROUP_INFO, type Group } from '@sauda/contracts';
import { layoutFor } from '../../scene/layout.ts';
import { zoneKey, type Beat, type Scene, type SceneCard, type SlotBox, type Zone } from '../../scene/types.ts';

/** Invented games for looking at the table. Not rules: only places and beats. */
export type Spot = [zone: Zone, ids: string[]];
export interface Game { players: number; spots: Map<string, Spot>; draw: number; open: boolean; shut: boolean; active: number }
const NAMES = ['Nipun', 'Riya', 'Kabir', 'Ayush', 'Meher'];
const deck = (n: number) => Array.from({ length: n }, (_, d) => DECK.map((c) => (d ? `${c.id}-d${d + 1}` : c.id))).flat();
const shuffled = (ids: string[]) => { const a = [...ids]; let s = 41; for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

export function newGame(players: number, o: { decks?: number; hand?: number; open?: boolean; bank?: number; sets?: number; shut?: boolean } = {}): Game {
  const { decks = 1, hand = players === 2 ? 7 : 5, open = false, bank = 3, sets = 3 } = o;
  const pool = shuffled(deck(decks)), g: Game = { players, spots: new Map(), draw: 0, open, shut: !!o.shut, active: 0 };
  const take = (f: (id: string) => boolean) => { const i = pool.findIndex(f); return i < 0 ? undefined : pool.splice(i, 1)[0]; };
  const put = (z: Zone, ids: (string | undefined)[]) => g.spots.set(zoneKey(z), [z, ids.filter((x): x is string => !!x)]);
  const groups: Group[] = ['laal', 'hara', 'gehra', 'rail', 'gulabi', 'peela', 'aasman', 'santri', 'mitti', 'seva'];
  for (let s = 0; s < players; s++) {
    for (let k = 0; k < sets; k++) {
      const gr = groups[(s * sets + k) % 10]!, want = s === 0 && k === 0 ? GROUP_INFO[gr].size - 1 : 1 + ((s + k) % Math.min(3, GROUP_INFO[gr].size));
      const slugs = GROUP_INFO[gr].cities.map(([c]) => c);
      put({ at: 'set', seat: s, setId: `s${k + 1}`, group: gr }, slugs.slice(0, want).map((c) => take((id) => id.startsWith(`prop-${c}`))));
    }
    put({ at: 'bank', seat: s }, Array.from({ length: bank }, () => take((id) => id.startsWith('cash'))));
  }
  for (let s = 0; s < players; s++) put({ at: 'hand', seat: s }, Array.from({ length: hand }, (_, i) => take((id) => (s === 0 && i < 4 ? id.startsWith(['act-nahi', 'rent-laal', 'act-chori', 'wild-'][i]!) : true))));
  put({ at: 'discard' }, Array.from({ length: 5 }, () => take((id) => id.startsWith('act') || id.startsWith('rent'))));
  put({ at: 'centre' }, []); g.draw = pool.length; return g;
}
export const clone = (g: Game): Game => ({ ...g, spots: new Map([...g.spots].map(([k, [z, ids]]) => [k, [z, [...ids]] as Spot])) });
const veil = new Map<string, number>(); const nameless = (id: string) => { if (!veil.has(id)) veil.set(id, veil.size + 1); return veil.get(id)!; };
const ids = (g: Game, key: string) => g.spots.get(key)?.[1] ?? [];
export const move = (g: Game, id: string, to: Zone) => { for (const [, [, l]] of g.spots) { const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); } const k = zoneKey(to); if (!g.spots.has(k)) g.spots.set(k, [to, []]); g.spots.get(k)![1].push(id); };

export function sceneOf(g: Game, beat: Beat | null = null, reveal = false): Scene {
  const cards: SceneCard[] = [];
  for (const [, [zone, list]] of g.spots) list.forEach((id, index) => {
    const secret = !reveal && ((zone.at === 'hand' && zone.seat !== 0 && !g.open) || (zone.at === 'bank' && zone.seat !== 0 && g.shut));
    cards.push({ key: secret ? `hidden:${nameless(id)}` : id, card: secret ? null : id, zone, index, of: list.length, faceUp: !secret,
      ...(id.startsWith('wild') && zone.at === 'set' ? { as: zone.group } : {}) });
  });
  for (let i = 0; i < g.draw; i++) cards.push({ key: `hidden:d${i}`, card: null, zone: { at: 'draw' }, index: i, of: g.draw, faceUp: false });
  return { cards, drawCount: g.draw, beat, seats: Array.from({ length: g.players }, (_, i) => ({ seat: i, name: NAMES[i]!, place: i, active: i === g.active, away: false })) };
}

/** The page's own layout, so what is judged here is what players get. `slip` keeps clear of nothing. */
export function slotsFor(g: Game, W: number, H: number): Map<string, SlotBox> {
  const l = layoutFor({ width: W, height: H, text: 1 }, sceneOf(g), { you: 0, config: { openHands: g.open } } as never), m = new Map(l.slots), box = (r: { x: number; y: number; width: number; height: number }) => ({ ...r, cardWidth: 0 });
  m.set('runner', box(l.runner)); if (l.caption.width > 60) m.set('name', box(l.caption)); return m;
}
/** An older layout with larger cards for the others. */
export function roomySlots(g: Game, W: number, H: number): Map<string, SlotBox> {
  const m = new Map<string, SlotBox>(), put = (k: string, x: number, y: number, width: number, height: number, cardWidth: number) => m.set(k, { x, y, width, height, cardWidth });
  const A = 88 / 63, phone = W < 700, sets = (s: number) => [...g.spots.values()].filter(([z]) => z.at === 'set' && z.seat === s).map(([z]) => zoneKey(z));
  const row = (keys: string[], x: number, y: number, w: number, cw: number, stagger: number, gap: number) => keys.forEach((k, i) => put(k, x + i * Math.min(cw + gap, (w - cw) / Math.max(1, keys.length - 1)), y, cw, cw * A + stagger, cw));
  if (phone) {
    put('hand:0', 10, H - 146, W - 20, 136, 84);
    put('bank:0', 12, H - 258, 86, 81, 58); row(sets(0), 110, H - 284, W - 122, 62, 24, 8);
    put('draw', W / 2 - 122, 356, 76, 76 * A, 76); put('discard', W / 2 - 38, 356, 76, 76 * A, 76); put('centre', W / 2 + 46, 356, 76, 76 * A, 76);
    if (g.players === 2) { put('hand:1', 96, 46, 198, 42 * A, 42); put('bank:1', 14, 152, 76, 50 * A, 50); row(sets(1), 110, 140, W - 122, 58, 24, 8); put('bell', 334, 38, 44, 78, 0); }
    else for (let s = 1; s < g.players; s++) { const c = (s - 1) % 2, r = (s - 1) >> 1, x = 10 + c * 190, y = 34 + r * 146; put(`hand:${s}`, x + 60, y, 118, 26 * A, 26); put(`bank:${s}`, x, y, 50, 30 * A, 30); row(sets(s), x, y + 50, 180, 38, 18, 5); }
  } else {
    put('hand:0', W / 2 - 400, H - 166, 800, 108 * A, 108); put('bank:0', W / 2 - 560, H - 330, 150, 80 * A, 80); row(sets(0), W / 2 - 380, H - 338, 760, 84, 30, 18);
    const cy = H / 2 - 150; put('draw', W / 2 - 176, cy, 100, 100 * A, 100); put('discard', W / 2 - 50, cy, 100, 100 * A, 100); put('centre', W / 2 + 76, cy, 100, 100 * A, 100);
    const side: Record<number, [number, number][]> = { 2: [[W / 2 - 200, 34]], 5: [[40, H - 330], [40, 60], [W - 440, 60], [W - 440, H - 330]] };
    (side[g.players] ?? side[5]!).slice(0, g.players - 1).forEach(([x, y], i) => { const s = i + 1; put(`hand:${s}`, x + 90, y, 220, 44 * A, 44); put(`bank:${s}`, x, y, 80, 48 * A, 48); row(sets(s), x, y + 82, 390, 62, 22, 14); });
  }
  return m;
}

let nextBeat = 1;
export type Move = 'deal' | 'draw' | 'play' | 'rivalPlay' | 'pay' | 'steal' | 'swap' | 'nahi' | 'setComplete' | 'shuffle' | 'turn' | 'win';
/** The game after a move, and the beat that shows it. */
export function act(g0: Game, kind: Move): [Game, Scene] {
  const g = clone(g0), id = nextBeat++; const say = (b: Partial<Beat> & Pick<Beat, 'kind' | 'cards'>, reveal = false): [Game, Scene] => [g, sceneOf(g, { id, from: null, to: null, ...b }, reveal)];
  const rival = Math.min(2, g.players - 1), keyOf = (cid: string) => sceneOf(g).cards.find((c) => c.card === cid)?.key ?? cid;
  switch (kind) {
    case 'deal': { const s = sceneOf(g); const by = Array.from({ length: g.players }, (_, i) => s.cards.filter((c) => c.zone.at === 'hand' && c.zone.seat === i).map((c) => c.key)); return say({ kind, cards: Array.from({ length: Math.max(...by.map((b) => b.length)) }, (_, i) => by.map((b) => b[i])).flat().filter((k): k is string => !!k) }); }
    case 'draw': { const have = new Set([...g.spots.values()].flatMap(([, l]) => l)), two = DECK.filter((c) => !have.has(c.id)).slice(3, 5).map((c) => c.id); two.forEach((c) => move(g, c, { at: 'hand', seat: 0 })); g.draw -= 2; return say({ kind, cards: two, to: 0 }); }
    case 'play': { const c = ids(g, 'hand:0')[1]!; move(g, c, { at: 'centre' }); return say({ kind, cards: [c], from: 0 }); }
    case 'rivalPlay': { const c = ids(g, `hand:${rival}`)[0]!; move(g, c, { at: 'discard' }); return say({ kind: 'play', cards: [c], from: rival }); }
    case 'pay': { const cs = [...ids(g, `bank:${rival}`)].slice(0, 3); cs.forEach((c) => move(g, c, { at: 'bank', seat: 0 })); return say({ kind, cards: cs.map(keyOf), from: rival, to: 0, amount: 6 }); }
    case 'steal': { const [z, l] = [...g.spots.values()].find(([z, l]) => z.at === 'set' && z.seat === rival && l.length > 0)!; const c = l.at(-1)!, gr = (z as { group: Group }).group; move(g, c, { at: 'set', seat: 0, setId: 's9', group: gr }); return say({ kind, cards: [c], from: rival, to: 0 }); }
    case 'swap': { const sets = [...g.spots.values()], a = sets.find(([z, l]) => z.at === 'set' && z.seat === 0 && l.length)!, b = sets.find(([z, l]) => z.at === 'set' && z.seat === rival && l.length)!; const x = a[1].at(-1)!, y = b[1].at(-1)!; move(g, x, b[0]); move(g, y, a[0]); return say({ kind, cards: [x, y], from: 0, to: rival }); }
    case 'nahi': { const c = ids(g, 'hand:0').find((i) => i.startsWith('act-nahi'))!; move(g, c, { at: 'discard' }); return say({ kind, cards: [c], from: 0 }); }
    case 'setComplete': { const [z, l] = [...g.spots.values()].find(([z]) => z.at === 'set' && z.seat === 0)!; const gr = (z as { group: Group }).group, have = new Set(l), slug = GROUP_INFO[gr].cities.map(([s]) => `prop-${s}-01`).find((i) => !have.has(i))!; move(g, slug, z); return say({ kind, cards: [slug], from: 0, to: 0, group: gr }); }
    case 'shuffle': { const n = ids(g, 'discard').length; g.spots.get('discard')![1].length = 0; g.draw += n; return say({ kind, cards: [] }); }
    case 'turn': return say({ kind, cards: [], to: 0 });
    case 'win': { const cs = [...g.spots.values()].filter(([z]) => z.at === 'set' && z.seat === 0).flatMap(([, l]) => l); return say({ kind, cards: cs, to: 0 }, true); }
  }
}
