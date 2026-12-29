import { MODES } from '@sauda/contracts';
import { describe, expect, it } from 'vitest';
import { beatDone, EMPTY_QUEUE, enqueue, restingPlaces, settle, skip, type Queue } from '../src/scene/queue.js';
import { layoutFor } from '../src/scene/layout.js';
import { poseIn, RATIO } from '../src/scene/poses.js';
import { isBuilding } from '../src/scene/queue.js';
import { sceneOf } from '../src/scene/scene.js';
import { zoneKey, type Scene } from '../src/scene/types.js';
import type { StateView } from '@sauda/contracts';
import { simulate } from './sim.js';

const drain = (q: Queue, view: StateView, each: (s: Scene) => void): Queue => {
  for (let i = 0; q.current; i++) {
    if (i > 200) throw new Error('queue never ends');
    each(sceneOf(view, q));
    q = beatDone(q, q.current.id);
  }
  return q;
};
/** What the scene holds, zone by zone. The discard pile only shows its top. */
const tally = (keys: Iterable<[string, string]>) => {
  const out: Record<string, string[]> = {};
  for (const [k, z] of keys) if (z !== 'discard' && z !== 'centre') (out[z] ??= []).push(k);
  for (const z of Object.values(out)) z.sort();
  return out;
};

describe('the scene', () => {
  for (const mode of MODES) {
    it(`ends every update where the view says, ${mode.id}`, () => {
      for (const you of [0, 3]) {
        let q = EMPTY_QUEUE;
        for (const { events, view } of simulate(`scene-${mode.id}`, 5, mode.rules, you)) {
          q = enqueue(q, view, events);
          q = drain(q, view, (s) => {
            expect(new Set(s.cards.map((c) => c.key)).size).toBe(s.cards.length);
            for (const c of s.cards) if (c.card === null) expect(c.faceUp).toBe(false);
          });
          const s = sceneOf(view, q);
          expect(tally(s.cards.map((c) => [c.key, zoneKey(c.zone)]))).toEqual(tally([...restingPlaces(view, q.centre)].map(([k, z]) => [k, zoneKey(z)])));
          expect(s.beat).toBe(null);
        }
      }
    });
  }

  it('never leaks a card the view does not show', () => {
    let q = EMPTY_QUEUE;
    for (const { events, view } of simulate('leak', 5, {}, 2)) {
      q = enqueue(q, view, events);
      const s = sceneOf(view, q);
      if (view.phase !== 'over') for (const c of s.cards) if (c.zone.at === 'hand' && c.zone.seat !== 2 && c.card) expect(s.beat || q.waiting.length).toBeTruthy();
      q = skip(q);
      if (view.phase !== 'over') for (const c of sceneOf(view, q).cards) if (c.zone.at === 'hand' && c.zone.seat !== 2) expect(c.card).toBe(null);
    }
  });

  it('can be skipped at any point and lands in the same place', () => {
    let a = EMPTY_QUEUE; let b = EMPTY_QUEUE;
    for (const { events, view } of simulate('skip', 4)) {
      a = drain(enqueue(a, view, events), view, () => {});
      b = skip(enqueue(b, view, events));
      expect(sceneOf(view, b).cards).toEqual(sceneOf(view, a).cards);
    }
  });
});

const SIZES: [number, number][] = [[320, 568], [320, 640], [360, 740], [390, 844], [430, 932], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]];
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  Math.min(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

describe('the layout', () => {
  for (const [width, height] of SIZES) for (const text of [1, 2]) {
    it(`fits five players at ${width}x${height}, text ${text}`, () => {
      const bad = new Set<string>();
      let smallest = 999; let strip = 999; let where = '';
      for (const mode of ['classic', 'khula', 'bada', 'toofan']) {
        const rules = MODES.find((m) => m.id === mode)!.rules;
        let q = EMPTY_QUEUE; let i = 0;
        for (const { events, view } of simulate(`fit-${mode}`, 5, rules)) {
          q = skip(enqueue(q, view, events));
          if (i++ % 5) continue;
          const scene = sceneOf(view, q);
          const l = layoutFor({ width, height, text }, scene, view);
          const idle = !scene.cards.some((c) => c.zone.at === 'centre');
          const boxes = [...l.slots].filter(([k]) => k !== 'runner' && !(idle && k === 'centre') && !(k === 'centre' && width < 600)).map(([k, s]) => [k, s] as const);
          for (const s of l.seats) boxes.push([`name ${s.seat}`, { ...s.name, cardWidth: 0 }], [`count ${s.seat}`, { ...s.handCount, cardWidth: 0 }], [`total ${s.seat}`, { ...s.bankTotal, cardWidth: 0 }]);
          boxes.push(['caption', { ...l.caption, cardWidth: 0 }], ['status', { ...l.status, cardWidth: 0 }], ['bar', { ...l.bankBox, cardWidth: 0 }]);
          boxes.splice(boxes.findIndex(([k]) => k === 'bank:0'), 1); // it lies inside its box
          for (const [k, s] of boxes) {
            if (s.x < -0.5 || s.y < -0.5 || s.x + s.width > width + 0.5 || s.y + s.height > height + 0.5) bad.add(`${mode} ${k.replace(/s\d+/, '')} off the table`);
            if (s.width < 0 || s.height < 0) bad.add(`${mode} ${k} negative`);
          }
          for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) if (overlap(boxes[a]![1], boxes[b]![1]) > 1) bad.add(`${mode} ${boxes[a]![0].replace(/s\d+/, '')} over ${boxes[b]![0].replace(/s\d+/, '')}`);
          for (const c of scene.cards) {
            const slot = l.slots.get(zoneKey(c.zone));
            if (!slot) { bad.add(`no slot for ${zoneKey(c.zone)}`); continue; }
            if (c.zone.at === 'set' && !isBuilding(c.key as string)) where = slot.cardWidth < smallest ? `${mode} seat ${c.zone.seat} of ${view.players[c.zone.seat]!.sets.length} sets in ${Math.round(l.mySets.height)}` : where, smallest = Math.min(smallest, slot.cardWidth);
          }
          const hand = scene.cards.filter((c) => c.zone.at === 'hand' && c.zone.seat === 0).map((c) => poseIn(c, l.slots.get('hand:0')!));
          hand.forEach((p, k) => { const n = hand[k + 1]; if (n && Math.abs(n.y - p.y) < p.w * RATIO * 0.3) strip = Math.min(strip, n.x - p.x); });
        }
      }
      if (process.env.SHOW) console.log(width, height, text, 'smallest set card', smallest, 'hand strip', Math.round(strip), where);
      expect([...bad]).toEqual([]);
      // Icon, colour and count stay legible down to this.
      expect(smallest).toBeGreaterThanOrEqual(width >= 390 ? 28 : width >= 360 ? 27 : height < 600 ? 14 : text === 2 ? 20 : 22);
      expect(strip).toBeGreaterThanOrEqual(26);
    });
  }

  it('shows nine cards whole, wide enough for their names', () => {
    for (const [width, height] of SIZES) {
      const view = [...simulate('nine', 5)][0]!.view;
      const slot = layoutFor({ width, height, text: 1 }, sceneOf(view, settle(view)), view).slots.get('hand:0')!;
      const ps = Array.from({ length: 9 }, (_, index) => poseIn({ zone: { at: 'hand', seat: 0 }, index, of: 9, key: 'x' as never, faceUp: true }, slot));
      ps.forEach((p, i) => {
        expect(p.w, `${width}x${height}`).toBeGreaterThanOrEqual(58);
        const n = ps[i + 1];
        if (n && n.y === p.y) expect(n.x - p.x, `${width}x${height}`).toBeGreaterThanOrEqual(p.w);
        else if (n) expect(n.y - p.y, `${width}x${height}`).toBeGreaterThanOrEqual(p.w * RATIO * (height < 600 ? 0.75 : 0.85)); // value and name end at 0.6
        expect(p.y + (p.w * RATIO) / 2).toBeLessThanOrEqual(height);
      });
    }
  });

  it('gives a hand of fourteen a readable strip each', () => {
    for (const [width, height] of SIZES) {
      const slotWidth = width - 8;
      const slot = { x: 4, y: 0, width: slotWidth, height: 160, cardWidth: Math.min(116, width * 0.27) };
      void height;
      const ps = Array.from({ length: 14 }, (_, index) => poseIn({ zone: { at: 'hand', seat: 0 }, index, of: 14, key: 'x' as never, faceUp: true }, slot));
      ps.forEach((p) => expect(p.w).toBeGreaterThanOrEqual(58));
      ps.forEach((p, i) => { const n = ps[i + 1]; if (n && Math.abs(n.y - p.y) < 20) expect(n.x - p.x).toBeGreaterThanOrEqual(26); });
    }
  });
});
