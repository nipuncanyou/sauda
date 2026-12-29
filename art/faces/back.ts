import { BRASS, EDGE, INDIGO, PAPER } from './tokens.ts';
import { seal } from './marks.ts';

const T = 45; // tile: 630 / 14
export function renderBack(opts: { width?: number | string } = {}): string {
  const { width = '63mm' } = opts;
  const lines: string[] = [];
  for (let k = -20; k < 36; k++) lines.push(`M${k * T} 0l880 880M${k * T} 0l-880 880`);
  const stars: string[] = [];
  for (let j = 0; j <= 40; j++) for (let i = 0; i <= 28; i++) {
    const x = i * (T / 2), y = j * (T / 2);
    if ((i + j) % 2 === 0) stars.push(`M${x - 6} ${y}l6 -6l6 6l-6 6z`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" width="${width}"><clipPath id="bk"><rect x="20" y="20" width="590" height="840" rx="10"/></clipPath>`
    + `<rect width="630" height="880" rx="30" fill="${PAPER}"/><g clip-path="url(#bk)"><rect width="630" height="880" fill="${INDIGO}"/>`
    + `<g transform="translate(0 -10)"><path d="${lines.join('')}" fill="none" stroke="${BRASS}" stroke-width="7"/><path d="${lines.join('')}" fill="none" stroke="${INDIGO}" stroke-width="2.500"/><path d="${stars.join('')}" fill="${BRASS}"/></g>`
    + `<path d="M315 316L439 440L315 564L191 440z" fill="${INDIGO}" stroke="${BRASS}" stroke-width="7"/>${seal(315, 440, 112, BRASS)}`
    + `</g><rect x="28" y="28" width="574" height="824" rx="6" fill="none" stroke="${INDIGO}" stroke-width="16"/><rect x="36" y="36" width="558" height="808" fill="none" stroke="${BRASS}" stroke-width="3.500"/><rect x="1.5" y="1.5" width="627" height="877" rx="28.5" fill="none" stroke="${EDGE}" stroke-width="3"/></svg>`;
}
