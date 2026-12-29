/** Block-print motifs, cut as a wood block would be: solid shapes and straight knife lines. Each sits in a box from -50 to 50. */
import type { ActionName, Group } from '../../../packages/contracts/src/cards.ts';
import { ICONS } from '../../icons/icons.ts';

const p = (d: string, f: string) => `<path fill="${f}" fill-rule="evenodd" d="${d}"/>`;
type Draw = (f: string, g: string) => string;
/** A property card: colour band, two lines of rent. */
const deed = (x: number, y: number, r: number, f: string, g: string) => `<g transform="translate(${x} ${y}) rotate(${r})">${p('M-23 -33H23V33H-23z', g) + p('M-20 -30H20V30H-20zM-15 -8H15V25H-15z', f) + p('M-10 2H10V7H-10zM-10 13H10V18H-10z', f)}</g>`;
const arrow = (x: number, y: number, r: number, f: string, g: string) => `<g transform="translate(${x} ${y}) rotate(${r})">${p('M-29 -11H4V-26L36 0L4 26V11H-29z', g) + p('M-25 -7H8V-17L29 0L8 17V7H-25z', f)}</g>`;
/** The rupee, cut in a coin. */
const coin = (x: number, y: number, s: number, f: string, g: string) => `<g transform="translate(${x} ${y}) scale(${s})">${p('M0 -25A25 25 0 1 1 0 25A25 25 0 1 1 0 -25z', g) + p('M0 -21A21 21 0 1 1 0 21A21 21 0 1 1 0 -21z', f)}<path d="M-9 -11H10M-9 -4H10M-7 -11C6 -11 6 3 -7 3L6 13" fill="none" stroke="${g}" stroke-width="3.500"/></g>`;
const lines = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const at = (x: number, y: number, z: number, r: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${z})">${body}</g>`;
/** Outline first, so that it stays clear of what it holds. */
const cut = (draw: (c: string, grow: number) => string, f: string, g: string) => draw(g, 6) + draw(f, 0);
/** A raised palm. */
const palm = (c: string, k = 0) => lines('M-20 4V-25M-7 0V-36M7 0V-37M20 4V-28', c, 10.500 + k) + lines('M-21 22L-36 2', c, 11 + k) + lines('M-19 6H19V20C19 30 12 33 6 33H-6C-13 33 -19 28 -19 20z', c, 12.500 + k) + p('M-19 6H19V20C19 30 12 33 6 33H-6C-13 33 -19 28 -19 20z', c);
/** A fist closed on whatever is at its left: four fingers across the front, the back of the hand, the cuff. */
const grab = (f: string, g: string) => cut((c, k) => p(k ? 'M8 -24H52V28H8z' : 'M12 -21H36V24H12zM40 -19H50V22H40z', c) + lines('M-7 -15H16M-10 -4H16M-10 7H16M-6 18H16', c, 8.500 + k), f, g);
/** An open hand from the left, palm up. */
const open = (f: string, g: string) => cut((c, k) => (k ? '' : p('M-50 12H-41V46H-50z', c)) + lines('M-34 20C-26 13 -16 14 -8 20H8C15 20 15 28 8 28H-4M6 33L34 20C42 16 48 23 41 29L18 42H-34z', c, 5 + k) + p('M-36 20C-26 13 -16 14 -8 20H10V30L36 21L40 28L18 42H-36z', c), f, g) + lines('M10 29H-6', g, 3);
/** The back of any card. */
const back = (f: string, g: string) => p('M-22 -32H22V32H-22z', g) + p('M-19 -29H19V29H-19z', f) + p('M0 -14L10 0L0 14L-10 0z', g);
export const ACTION_MOTIF: Readonly<Record<ActionName, Draw>> = {
  // a whole set, going
  kabza: (f, g) => deed(-31, -3, -20, f, g) + deed(-20, -5, -9, f, g) + deed(-7, -4, 3, f, g) + at(14, 6, .92, 0, grab(f, g)),
  // stop
  nahi: (f, g) => p('M-20 -49H20L49 -20V20L20 49H-20L-49 20V-20z', f) + p('M-17.500 -43H17.500L43 -17.500V17.500L17.500 43H-17.500L-43 17.500V-17.500zM-16 -39L-39 -16V16L-16 39H16L39 16V-16L16 -39z', g) + at(2, 2, .84, 0, palm(g)),
  // one card, going
  chori: (f, g) => at(-17, -3, 1.2, -5, deed(0, 0, 0, f, g)) + at(8, 6, .95, 0, grab(f, g)),
  // one out, one in
  adlaBadli: (f, g) => at(-29, 0, .84, 0, deed(0, 0, 0, f, g)) + at(29, 0, .84, 0, deed(0, 0, 0, f, g)) + at(-3, -37, .95, 0, arrow(0, 0, 0, f, g)) + at(3, 37, .95, 0, arrow(0, 0, 180, f, g)),
  // one player pays
  vasooli: (f, g) => at(0, 2, 1, 0, open(f, g)) + coin(4, -22, 1.05, f, g),
  // everybody pays
  shagun: (f, g) => at(0, 7, 1, 0, open(f, g)) + ([[-33, -10, -48], [4, -33, 0], [40, -10, 48]] as const).map(([x, y, r]) => coin(x, y, .62, f, g) + at(x, y, 1, r, p('M-7 18H7L0 28z', f))).join(''),
  // two more from the pile
  chalo: (f, g) => [12, 6, 0].map((k) => at(-26 - k * .2, 6 + k, 1, 0, back(f, g))).join('') + at(6, -6, 1, 10, back(f, g)) + at(29, -4, 1, 24, back(f, g)),
  // flat roof, water tank, one good door
  makan: (f, g) => p('M-46 -20H46V-10H40V50H-40V-10H-46zM-30 -40H-6V-20H-30z', f) + p('M-9 50V20C-9 10 -4 8 0 2C4 8 9 10 9 20V50zM-31 6H-17V24H-31zM17 6H31V24H17zM-40 -5H40V-2H-40z', g) + p('M-26 6h4v18h-4zM22 6h4v18h-4z', f),
  // four storeys of arches
  hotel: (f, g) => p('M-34 -40L0 -52L34 -40V50H-34z', f) + [-30, -8, 14].map((y) => [-23, 0, 23].map((x) => p(`M${x - 6} ${y + 14}V${y + 4}L${x} ${y - 3}L${x + 6} ${y + 4}V${y + 14}z`, g)).join('')).join('') + p('M-8 50V38L0 31L8 38V50zM-34 -36H34V-33H-34z', g),
  // times two
  doGuna: (f, g) => p('M-46 -8L-37 -17L-25 -5L-13 -17L-4 -8L-16 4L-4 16L-13 25L-25 13L-37 25L-46 16L-34 4z', f) + `<path d="M11 -14C11 -38 43 -38 43 -15C43 2 14 14 12 32H46" fill="none" stroke="${f}" stroke-width="13"/>`,
};
/** The group icon, drawn as a block. */
export const groupMotif = (grp: Group, f: string, sw = 2.6) => `<g transform="translate(-50 -50) scale(4.167)" color="${f}" stroke="${f}" fill="none" stroke-width="${sw}">${ICONS[grp]}</g>`;

/** Small buti that fills the field. */
export const buti = (x: number, y: number, s: number, f: string) => `<path transform="translate(${x} ${y}) scale(${s})" fill="${f}" d="M0 -14C6 -8 6 -3 0 0C-6 -3 -6 -8 0 -14zM-12 -4C-6 -4 -2 -1 -1 5C-8 5 -12 1 -12 -4zM12 -4C6 -4 2 -1 1 5C8 5 12 1 12 -4zM-1.500 2h3v12h-3z"/>`;
/** The cusped arch of a printed tent panel. x, y is the top left of its box, rise the height of the crown. */
export function arch(x: number, y: number, w: number, h: number, rise: number, n = 4): string {
  const cx = x + w / 2, tip = rise * .17, half = Array.from({ length: n + 1 }, (_, i) => { const u = Math.pow(i / n, 1.12); return [w / 2 * (1 - .84 * Math.pow(u, 1.55)), y + tip + (rise - tip) * (1 - u)] as const; });
  const L = half.map(([a, b]) => [cx - a, b] as const), R = half.map(([a, b]) => [cx + a, b] as const).reverse(), run = (q: readonly (readonly [number, number])[]) => q.slice(1).map((b, i) => { const a = q[i] ?? b, r = (Math.hypot(b[0] - a[0], b[1] - a[1]) * .6).toFixed(1); return `A${r} ${r} 0 0 1 ${b[0].toFixed(1)} ${b[1].toFixed(1)}`; }).join('');
  const [rx, ry] = R[0] ?? [cx, y], e = rx - cx, H = ry - y; return `M${x} ${y + h}V${y + rise}${run(L)}C${cx - e} ${ry - H * .62} ${cx - e * .3} ${ry - H * .6} ${cx} ${y}C${cx + e * .3} ${ry - H * .6} ${rx} ${ry - H * .62} ${rx} ${ry}${run(R)}V${y + h}z`; }
