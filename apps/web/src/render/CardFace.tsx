import { memo, useLayoutEffect, useRef } from 'react';
import type { CardId, Group } from '@sauda/contracts';
// The one line that picks the card faces.
import { DEFS, draw } from './faces/plate.js';

export { DEFS, draw };

export type FaceSize = 'full' | 'small' | 'tiny';
export interface FaceProps {
  /** null draws the back. */
  card: CardId | null;
  size: FaceSize;
  /** Group a wild counts as now. */
  as?: Group | undefined;
  /** Cards held in this set, on its top card; 0 on the cards under it, which then say nothing. */
  held?: number | undefined;
  /** Rent this set earns now, for faces that print it. */
  rent?: number | undefined;
}

export const sizeFor = (width: number): FaceSize => (width < 58 ? 'tiny' : width < 150 ? 'small' : 'full');

/** Parsed once per face, then copied. Inline styles are set by script because the page's security policy blocks style attributes. */
const parsed = new Map<string, SVGSVGElement>();
function build(p: FaceProps): SVGSVGElement {
  const key = [p.card, p.size, p.as, p.held, p.rent].join('|');
  let svg = parsed.get(key);
  if (!svg) {
    const box = document.createElement('div');
    box.innerHTML = draw(p).replace(/ style="font-variation-settings:([^"]*)"/g, ' data-fvs="$1"').replace(/^(<svg[^>]*?) style="[^"]*"/, '$1');
    svg = box.firstElementChild as SVGSVGElement;
    svg.querySelectorAll<SVGElement>('[data-fvs]').forEach((t) => {
      t.style.fontVariationSettings = t.dataset.fvs!;
      t.removeAttribute('data-fvs');
    });
    svg.setAttribute('width', '100%');
    svg.removeAttribute('height');
    svg.removeAttribute('role');
    svg.removeAttribute('aria-label');
    svg.setAttribute('aria-hidden', 'true');
    parsed.set(key, svg);
  }
  return svg.cloneNode(true) as SVGSVGElement;
}

export const CardFace = memo(function CardFace(p: FaceProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { card: id, size, as, held, rent } = p;
  useLayoutEffect(() => {
    ref.current!.replaceChildren(build({ card: id, size, as, held, rent }));
  }, [id, size, as, held, rent]);
  return <span ref={ref} className="face" />;
});

/** Shared drawings for every face. Once per page, before the first card. */
export function FaceDefs() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current!.innerHTML = DEFS.replace(' style="position:absolute"', '');
  }, []);
  return <div ref={ref} className="defs" aria-hidden="true" />;
}
