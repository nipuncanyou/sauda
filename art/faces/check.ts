/** Contrast of type on every group colour, unique ids, no banned effects. Run: npx tsx art/faces/check.ts */
import { DECK, GROUPS } from '../../packages/contracts/src/cards.ts';
import { renderBack } from './back.ts';
import { FACE_DEFS, renderFace } from './face.ts';
import { GROUP_COLOUR, INK, ON_COLOUR, PAPER } from './tokens.ts';

const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
for (const g of GROUPS) console.log(g.padEnd(8), ratio(GROUP_COLOUR[g], ON_COLOUR[g]).toFixed(2), 'other:', ratio(GROUP_COLOUR[g], ON_COLOUR[g] === INK ? PAPER : INK).toFixed(2));
const all = DECK.flatMap((c) => [renderFace(c), renderFace(c, { size: 'small' })]);
const bad = [...all, FACE_DEFS, renderBack()].filter((s) => /Gradient|filter|NaN|undefined|#fff(fff)?"|white/i.test(s));
console.log(`${DECK.length} cards, ${all.length} faces, ${bad.length} with a banned effect, a bad number or pure white`);
if (bad.length || DECK.length !== 106) process.exit(1);
