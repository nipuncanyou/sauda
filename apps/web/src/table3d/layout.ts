import { GROUP_INFO, card as cardOf, type Group } from '@sauda/contracts';
import { poseIn } from '../scene/poses.ts';
import { isBuilding } from '../scene/queue.ts';
import { zoneKey, type Scene, type SceneCard, type SlotBox } from '../scene/types.ts';

/** Where a card lies at rest, in CSS pixels: centre, width and turn. */
export interface Place { x: number; y: number; width: number; /** Radians, clockwise on screen. */ turn: number }
/** What the top card of a set says about the set. `full` counts cities only. */
export interface Facts { buildings: number; held: number; full: boolean; rent: number; top: string }
export type SetFacts = ReadonlyMap<string, Facts>;

export const ASPECT = 88 / 63;

/** The same sums as the flat table, so both print the same words. */
export function setFacts(scene: Scene): SetFacts {
  const out = new Map<string, Facts & { group: Group }>();
  for (const c of scene.cards) {
    if (c.zone.at !== 'set') continue;
    const k = zoneKey(c.zone), f = out.get(k) ?? { buildings: 0, held: 0, full: false, rent: 0, top: '', group: c.zone.group }; out.set(k, f);
    if (isBuilding(c.card)) { f.buildings++; f.rent += cardOf(c.card!).value; } else { f.held++; f.top = c.key; }
  }
  for (const f of out.values()) { const { size, rent } = GROUP_INFO[f.group]; f.full = f.held >= size; f.rent += rent[Math.min(size, Math.max(1, f.held)) - 1]!; }
  return out;
}

/** Uses poseIn, the one rule the page's own hit targets follow, so a card is always under its target. */
export function placeCard(c: SceneCard, slots: ReadonlyMap<string, SlotBox>, facts?: SetFacts): Place | null {
  const k = zoneKey(c.zone), box = slots.get(k); if (!box) return null;
  const p = poseIn(c, box, facts?.get(k)?.buildings ?? 0);
  return { x: p.x, y: p.y, width: p.w, turn: (p.r * Math.PI) / 180 };
}
export const placeAll = (scene: Scene, slots: ReadonlyMap<string, SlotBox>) => { const f = setFacts(scene); return new Map(scene.cards.map((c) => [c.key, placeCard(c, slots, f)] as const)); };
