import { card } from '@sauda/contracts';
import { renderBack, renderFace } from '../../../../../art/round2/faces/index.ts';
import type { FaceProps } from '../CardFace.js';

/** Deed cards: a colour band with the name, the rent for every size of set, and what the card does in plain English. */

export const DEFS = '';

/** Width the art lays itself out for. It has its own drawing under 70 px, under 150 px and above. */
const WIDTH = { tiny: 48, small: 100, full: 300 } as const;

export function draw({ card: id, size, as, held }: FaceProps): string {
  // The paper's edge, so backs in a fan do not run into each other or the wood.
  if (id === null) return renderBack(size === 'full' ? 280 : 100).replace(/<\/svg>$/, '<rect x="5" y="5" width="620" height="870" rx="27" fill="none" stroke="#E4D7BC" stroke-width="10"/></svg>');
  const c = card(id);
  // No pictures until the new prints arrive (they go in `picture`, by pictureKey): the art draws a flat one.
  return renderFace(c, WIDTH[size], { ...(as && c.kind === 'wild' ? { as } : {}), ...(held !== undefined ? { held } : {}) });
}
