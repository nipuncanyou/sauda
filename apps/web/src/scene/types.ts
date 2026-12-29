import type { CardId, Group } from '@sauda/contracts';

/**
 * What is on the table, with no idea how it is drawn. The DOM table and the 3D table both render this.
 * One pure function makes it from the StateView and the animation queue. Owner: orchestrator.
 */

/** A card whose face this player may not know. Stable while it stays in one place. */
export type HiddenKey = `hidden:${string}`;

export type Zone =
  | { at: 'draw' }
  | { at: 'discard' }
  | { at: 'hand'; seat: number }
  | { at: 'bank'; seat: number }
  | { at: 'set'; seat: number; setId: string; group: Group }
  /** Played and being resolved, in the middle. */
  | { at: 'centre' };

export interface SceneCard {
  key: CardId | HiddenKey;
  /** null when face down or unknown. */
  card: CardId | null;
  zone: Zone;
  /** Position within the zone, 0 at the bottom or the left. */
  index: number;
  /** How many cards the zone holds. */
  of: number;
  faceUp: boolean;
  /** Group a wild counts as right now. */
  as?: Group;
}

export interface SceneSeat {
  seat: number;
  name: string;
  /** 0 is you at the near edge, then clockwise. */
  place: number;
  active: boolean;
  away: boolean;
}

/** One finished fact to show. State is already final when a beat starts, and a beat can always be skipped. */
export interface Beat {
  id: number;
  kind: 'deal' | 'draw' | 'play' | 'pay' | 'steal' | 'swap' | 'nahi' | 'setComplete' | 'shuffle' | 'turn' | 'win';
  /** Cards that move in this beat, in order. */
  cards: SceneCard['key'][];
  from: number | null;
  to: number | null;
  group?: Group;
  amount?: number;
  /** Seconds the picture stays still afterwards, so someone else's move can be read. */
  hold?: number;
}

export interface Scene {
  cards: SceneCard[];
  drawCount: number;
  seats: SceneSeat[];
  beat: Beat | null;
}

export interface TableProps {
  scene: Scene;
  /** Pixel boxes, measured from the DOM layout, that each zone must fill. The DOM owns layout, targets and focus. */
  slots: ReadonlyMap<string, SlotBox>;
  /** Being dragged by the finger: follow it 1:1, tilt at most 8 degrees, never drift after release. */
  drag: { key: SceneCard['key']; x: number; y: number } | null;
  lifted: SceneCard['key'] | null;
  /** Also held a little higher in your hand: nahi cards when you are asked, cards picked to throw away. */
  raised?: ReadonlySet<SceneCard['key']>;
  reducedMotion: boolean;
  /** Call once when a beat has been shown. The queue then moves on. */
  onBeatDone: (id: number) => void;
}

export interface SlotBox { x: number; y: number; width: number; height: number; cardWidth: number }

/** Key for `slots`. */
export const zoneKey = (z: Zone): string =>
  z.at === 'set' ? `set:${z.seat}:${z.setId}` : 'seat' in z ? `${z.at}:${z.seat}` : z.at;
