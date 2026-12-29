import { isBuilding } from './queue.js';
import type { SceneCard, SlotBox } from './types.js';

/** Card height over width: 88 by 63 mm. */
export const RATIO = 88 / 63;

/** Where one card lies inside its slot. x and y are the centre of the card. `w` is its width. */
export interface Pose { x: number; y: number; w: number; r: number; z: number }

/** Narrower than this, a card's name cannot be read, so cards overlap instead. */
const READABLE = 58;

/**
 * Your own hand: every card side by side with its name in sight, in one row or two, whichever lets the cards be larger.
 * `cardWidth` is the most a card may be. Only a very long hand on a narrow phone overlaps.
 */
function handPose(i: number, of: number, slot: SlotBox): Pose {
  const gap = Math.min(6, slot.width * 0.008);
  const fit = (rows: 1 | 2) => {
    const per = Math.ceil(of / rows);
    return { rows, per, w: Math.min(slot.cardWidth, (slot.width - (per - 1) * gap) / per, slot.height / (RATIO * (rows === 1 ? 1.02 : 2.03))) };
  };
  const one = fit(1);
  const two = fit(2);
  const { rows, per, w: free } = of < 3 || one.w >= two.w * 0.96 ? one : two;
  const w = Math.max(Math.min(READABLE, slot.cardWidth), free);
  const h = w * RATIO;
  const step = per > 1 ? Math.min(w + gap, (slot.width - w) / (per - 1)) : 0;
  const down = rows === 2 ? Math.min(h + gap, slot.height - h) : 0;
  const front = i >= per;
  const n = front ? of - per : Math.min(per, of);
  const k = front ? i - per : i;
  return { x: slot.x + slot.width / 2 + (k - (n - 1) / 2) * step, y: slot.y + (slot.height - down) / 2 + (front ? down : 0), w, r: 0, z: 200 + i };
}

/**
 * Spreads a zone's cards inside its box. The hit targets use this too, so a table that draws cards
 * somewhere else must keep each card's visible part under the same spot.
 */
export function poseIn(c: Pick<SceneCard, 'zone' | 'index' | 'of' | 'key' | 'faceUp'>, slot: SlotBox, buildings = 0): Pose {
  const w = slot.cardWidth;
  const h = w * RATIO;
  const cx = slot.x + slot.width / 2;
  const cy = slot.y + slot.height / 2;
  const { index: i, of } = c;
  switch (c.zone.at) {
    case 'hand': {
      if (w >= READABLE) return handPose(i, of, slot);
      // Everyone else's: a small fan of backs beside the count.
      const spread = of > 1 ? Math.min(w * 0.94, (slot.width - w * 1.1) / (of - 1)) : 0;
      const t = of > 1 ? (i / (of - 1)) * 2 - 1 : 0;
      return { x: cx + (i - (of - 1) / 2) * spread, y: cy, w, r: t * 9 * Math.min(1, of / 4), z: 200 + i };
    }
    case 'set': {
      const n = of - buildings;
      if (isBuilding(c.key as string)) {
        const k = i - n; // 0 house, 1 hotel
        const bw = w * 0.46;
        return { x: slot.x + slot.width - bw * 0.56, y: slot.y + bw * RATIO * (0.62 + k * 0.72), w: bw, r: 0, z: 60 + i };
      }
      const step = n > 1 ? (slot.width - w) / (n - 1) : 0;
      return { x: slot.x + w / 2 + i * step, y: cy, w, r: 0, z: 20 + i };
    }
    case 'centre': {
      const step = of > 1 ? Math.min(w * 0.34, (slot.width - w) / (of - 1)) : 0;
      return { x: cx + (i - (of - 1) / 2) * step, y: cy, w, r: of > 1 ? (i - (of - 1) / 2) * 3 : 0, z: 100 + i };
    }
    default: {
      // Piles: a real stack shows a little of its edges, never more than six.
      const depth = Math.min(of - 1 - i, 6);
      const lift = Math.min(of, 7) - 1 - depth;
      const d = w > 40 ? 0.9 : 0.5;
      const turn = c.zone.at === 'discard' ? ((String(c.key).charCodeAt(5) || 0) % 5) - 2 : 0;
      return { x: cx + lift * d * 0.4, y: cy - lift * d, w, r: turn, z: i };
    }
  }
}
