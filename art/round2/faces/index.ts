/**
 * Sauda card faces. Every card says in plain English what it is, what it does and what it is worth (docs/clear-brief.md).
 * renderFace(card, size, options) and renderBack(size) return an SVG string. No DOM, no dependencies.
 * Units are tenths of a millimetre: 630 x 880.
 */
import { ACTION_INFO, GROUPS, GROUP_INFO, type Card, type Group } from '../../../packages/contracts/src/cards.ts';
import { HOTEL_RENT, HOUSE_RENT } from '../../../packages/contracts/src/config.ts';
import { CASLON, FRANKLIN } from './metrics.ts';
import { ACTION_MOTIF, buti, groupMotif, arch } from './motifs.ts';

export const PAPER = '#F1EADB', INK = '#141110', FOIL = '#C09A4A', INDIGO = '#20274F', MADDER = '#8E2C1E', CLOTH = '#E4D7BC';
export const GROUP_COLOUR: Readonly<Record<Group, string>> = { mitti: '#8C4A2F', aasman: '#78AACB', gulabi: '#A5466C', santri: '#C1652B', laal: '#A83232', peela: '#C9A227', hara: '#2F6B4F', gehra: '#1F3A5F', rail: '#4A4A4A', seva: '#28736A' };
/** Dark enough for paper type or light enough for ink. */
export const ON_COLOUR: Readonly<Record<Group, string>> = { mitti: PAPER, aasman: INK, gulabi: PAPER, santri: INK, laal: PAPER, peela: INK, hara: PAPER, gehra: PAPER, rail: PAPER, seva: PAPER };
/** One ink per note. */
export const NOTE_INK: Readonly<Record<number, string>> = { 1: '#5D5449', 2: '#7C3347', 3: '#575F2B', 4: '#1F5B66', 5: '#98502A', 10: INDIGO };
export interface FaceOptions {
  /** Picture file for a slot (see pictureKey), or undefined when there is none. The print is drawn flat without it. */
  picture?: (key: string) => string | undefined;
  /** A wild in play: the colour it counts as. */
  as?: Group;
  /** Cards of this colour on the table together. Marks the rent they earn, and reads "2 of 3" at table size. */
  held?: number;
  /** No longer used. */
  markMissing?: boolean;
  /** Accessible name. Defaults to describe(card). */
  title?: string;
}

const kebab = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z]+/g, '-');
/** Slot names, made from the internal keys so they never change with the wording. Only actions, rent cards and the any-colour wild have pictures. */
export function pictureKey(c: Card): string {
  switch (c.kind) {
    case 'property': return `${c.group}-${kebab(c.city)}`;
    case 'action': return `action-${kebab(c.action)}`;
    case 'rent': return c.any ? 'rent-any' : `rent-${c.groups.join('-')}`;
    case 'wild': return c.any ? 'wild-any' : `wild-${c.groups.join('-')}`;
    case 'money': return `money-${c.value}`;
  }
}
const label = (g: Group) => GROUP_INFO[g].label;
const either = (gs: readonly Group[]) => gs.map(label).join(' or ');
const rentRule = (c: Extract<Card, { kind: 'rent' }>) => (c.any ? 'Choose one of your colours and one player. That player pays you the rent for it.' : `Choose ${either(c.groups)}. Every other player pays you your rent for that colour.`);
export function describe(c: Card): string {
  const worth = `Worth ${c.value} crore when you pay.`, bank = `Or bank it for ${c.value} crore.`;
  switch (c.kind) {
    case 'money': return `${c.value} crore. Money. Put it in your bank.`;
    case 'property': { const g = GROUP_INFO[c.group]; return `${c.city}, ${g.label} property. Rent: ${g.rent.map((n, i) => `${i + 1 === g.size ? `full set of ${g.size}` : cards(i + 1)} ${n} crore`).join(', ')}. ${worth}`; }
    case 'wild': return c.any ? 'Wild property. Use as any colour. Cannot be used to pay.' : `Wild property: use as ${either(c.groups)}. ${worth}`;
    case 'rent': return `Rent: ${c.any ? 'any colour' : either(c.groups)}. ${rentRule(c)} ${bank}`;
    case 'action': { const a = ACTION_INFO[c.action]; return `${a.label}. ${a.text} ${bank}`; }
  }
}
const cards = (n: number) => (n === 1 ? '1 card' : `${n} cards`);

/** Three drawings: on the table, in the hand, and full size. */
type Tier = 'tiny' | 'small' | 'full';
const tierOf = (px: number): Tier => (px < 70 ? 'tiny' : px < 150 ? 'small' : 'full');
const M = { s: CASLON, g: FRANKLIN } as const, FAMILY = { s: "'Libre Caslon Condensed',serif", g: "'Libre Franklin',sans-serif" } as const;
type Face = keyof typeof M;
const wide = (f: Face, s: string, z: number, ls = 0) => [...s].reduce((a, ch) => a + (M[f][ch] ?? .6), 0) * z + ls * s.length;
const fit = (f: Face, s: string, w: number, max: number, ls = 0) => Math.min(max, max * w / wide(f, s, max, ls));
interface T { a?: 'middle' | 'end'; ls?: number; w?: 400 | 700 }
const text = (f: Face, s: string | number, x: number, y: number, z: number, fill: string, o: T = {}) =>
  `<text class="t" x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" font-family="${FAMILY[f]}" font-weight="${o.w ?? 700}" font-size="${+z.toFixed(1)}" fill="${fill}"${o.a ? ` text-anchor="${o.a}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${s}</text>`;
const wrap = (s: string, w: number, z: number) => { const out: string[] = []; let line = ''; for (const word of s.split(' ')) { const t = line ? `${line} ${word}` : word; if (line && wide('g', t, z) > w) { out.push(line); line = word; } else line = t; } return [...out, line]; };
/** Same number of lines, as even as they will go, so no word is left alone. */
const balance = (s: string, w: number, z: number) => { let best = wrap(s, w, z); const n = best.length; for (let q = w - 12; q > w * .5; q -= 12) { const t = wrap(s, q, z); if (t.length > n) break; best = t; } return best; };
const rect = (x: number, y: number, w: number, h: number, f: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const mark = (g: string, cx: number, cy: number, s: number, cls = '') => `<g${cls ? ` class="${cls}"` : ''} transform="translate(${cx} ${cy}) scale(${s / 100})">${g}</g>`;
const clip = (id: string, d: string, inner: string) => `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`;

/* ---- cloth: the printed picture at the head of an action or rent card. Only the top 440 of 880 shows. ---- */
const PIC = 440;
const field = (f: string, x0 = 0, x1 = 630) => range(13).map((j) => range(9).map((i) => { const x = i * 84 + (j % 2) * 42 - 21, y = j * 73 - 8; return x < x0 + 14 || x > x1 - 14 ? '' : buti(x, y, 1.5, f); }).join('')).join('');
/** A printed tent panel: one motif in a cusped arch, sprigs outside it. */
export const cloth = (ground: string, ink: string, sprig: string, motif: (f: string, g: string) => string) => { const a = (k: number) => arch(198 + k, 24 + k * 1.25, 400 - 2 * k, 940, 176 - k * .5);
  return rect(0, 0, 630, 880, ground) + field(sprig) + `<path d="${a(0)}" fill="${ink}"/><path d="${a(11)}" fill="${ground}"/><path d="${a(20)}" fill="${ink}"/><path d="${a(24)}" fill="${ground}"/>` + mark(motif(ink, ground), 398, 272, 218); };
const STRONG = new Set(['nahi', 'kabza']), BLUE = new Set(['chalo', 'makan', 'hotel']);
/** Flat artwork for every slot. The cloth in pics/ is this, printed on cotton. */
export function flatPicture(c: Card): string {
  if (c.kind === 'action') return STRONG.has(c.action) ? cloth(MADDER, CLOTH, '#E4D7BC55', ACTION_MOTIF[c.action]) : cloth(CLOTH, BLUE.has(c.action) ? INDIGO : MADDER, '#2A201866', ACTION_MOTIF[c.action]);
  if (c.kind === 'rent' && !c.any) { const [a, b] = c.groups as [Group, Group];
    return ([[a, 0], [b, 315]] as const).map(([g, x]) => rect(x, 0, 315.5, 880, GROUP_COLOUR[g]) + field(ON_COLOUR[g] === INK ? '#14111026' : '#F1EADB26', x, x + 315)).join('') + rect(313, 0, 4, 880, PAPER); }
  if (c.kind === 'rent') return GROUPS.map((g, i) => { const x = (i % 2) * 315, y = Math.floor(i / 2) * 88; return rect(x, y, 315.5, 88.5, GROUP_COLOUR[g]) + mark(groupMotif(g, ON_COLOUR[g], 2), x + (i % 2 ? 158 : 238), y + 44, 62); }).join('') + rect(0, 440, 630, 440, INK);
  return GROUPS.map((g, i) => rect(i * 63, 0, 63.5, 880, GROUP_COLOUR[g]) + mark(groupMotif(g, ON_COLOUR[g], 2.4), i * 63 + 31.5, 330, 48)).join('');
}

/* ---- parts ---- */
const band = (y: number, h: number, f = PAPER) => `<rect class="b" x="0" y="${y}" width="630" height="${h}" fill="${f}"/>`;
const image = (href: string | undefined) => (href ? `<image href="${href}" width="630" height="880" preserveAspectRatio="xMidYMid slice"/>` : '');
/** Breaks a name so it can be set as large as the box allows, over at most n lines. Caps are .7 of the size. */
function setName(name: string, x: number, top: number, w: number, h: number, max: number, n: number, col: string): string {
  const words = name.split(' '); let best = { z: 0, lines: [name] };
  for (let bits = 0; bits < 1 << (words.length - 1); bits++) { const lines: string[] = []; words.forEach((q, i) => { if (i && !(bits >> (i - 1) & 1)) lines[lines.length - 1] += ` ${q}`; else lines.push(q); });
    if (lines.length > n) continue; const z = Math.min(max, ...lines.map((l) => fit('s', l, w, max)), h / (.95 + (lines.length - 1) * 1.1)); if (z > best.z + 2 || (z > best.z - .01 && lines.length < best.lines.length)) best = { z, lines }; }
  const { z, lines } = best, used = z * (.72 + (lines.length - 1) * 1.1), y0 = top + (h - used - z * .2) / 2 + z * .72;
  return lines.map((l, i) => text('s', l, x, y0 + i * z * 1.1, z, col)).join(''); }
/** The value, always with its unit. A ribbon at full size, a corner patch in the hand. */
function worth(t: Tier, v: number, ground: string, on: string): string {
  if (t === 'small') { const s = `${v} Cr`, w = wide('s', s, 124) + 56; return `<path d="M0 0H${w.toFixed(1)}V150H0z" fill="${ground}"/>` + text('s', s, 28, 116, 124, on); }
  return `<path d="M40 0H164V214L102 184L40 214z" fill="${ground}"/>` + text('s', v, 102, 112, v > 9 ? 116 : 128, on, { a: 'middle' }) + text('g', 'crore', 102, 156, 34, on, { a: 'middle' }); }
const says = (s: string, y: number, w: number, z: number, lead: number, col = INK) => balance(s, w, z).map((l, i) => text('g', l, 40, y + i * lead, z, col, { w: 400 })).join('');
const foot = (s: string, ground: string, on: string) => band(798, 82, ground) + text('g', s, 315, 852, fit('g', s, 560, 38), on, { a: 'middle' });
const slashes = (r: readonly number[]) => `${r.join(' / ')} Cr`;

/** Rent in words, one line for each number of cards. The line in force is marked. */
function table(g: Group, y: number, lead: number, z: number, build: boolean, held?: number): string {
  const G = GROUP_INFO[g], on = Math.min(held ?? 0, G.size), rows: [string, string, boolean][] = G.rent.map((n, i) => [i + 1 === G.size ? `Full set (${G.size})` : cards(i + 1), `${n} crore`, i + 1 === (on || G.size)]);
  if (build && G.buildable) rows.push(['+ house', `+${HOUSE_RENT} crore`, false], ['+ hotel', `+${HOTEL_RENT} crore`, false]);
  return rows.map(([a, b, hot], i) => { const q = y + i * lead; return (hot ? `<rect x="24" y="${(q - z * .36 - lead / 2).toFixed(1)}" width="582" height="${lead}" fill="${GROUP_COLOUR[g]}" fill-opacity=".2"/>` : i ? `<path d="M40 ${(q - z * .36 - lead / 2).toFixed(1)}H590" stroke="${INK}" stroke-opacity=".22" stroke-width="2"/>` : '')
    + text('g', a, 40, q, z, INK, { w: hot ? 700 : 400 }) + text('g', b, 590, q, z, INK, { a: 'end' }); }).join(''); }
/** A deed: the colour with the name on it, the rents, what it is worth. */
function deed(g: Group, name: string, v: number, kind: string, end: string, t: Tier, held?: number): string {
  const G = GROUP_INFO[g], col = GROUP_COLOUR[g], on = ON_COLOUR[g];
  // 0 is a card under others: only a strip of it shows, so it says nothing.
  if (t === 'tiny') return rect(0, 0, 630, 880, col) + (held === 0 ? '' : mark(groupMotif(g, on, 2.4), 315, 290, 380)) + band(610, 270) + (held === 0 ? '' : centred(held === undefined ? `Set of ${G.size}` : `${held} of ${G.size}`, 800, 190));
  if (t === 'small') { const s = slashes(G.rent), at = Math.min(held ?? 0, G.size), z = fit('s', s, 574, 158);
    const pre = at ? wide('s', `${G.rent.slice(0, at - 1).map((n) => `${n} / `).join('')}`, z) : 0, h = G.size;
    return rect(0, 0, 630, 880, PAPER) + rect(0, 0, 630, 520, col) + (v ? text('s', `${v} Cr`, 28, 116, 124, on) : text('g', 'Wild', 28, 106, 90, on)) + mark(groupMotif(g, on, 2.4), 540, 82, 118) + setName(name, 28, 170, 574, 330, 168, 3, on)
      + text('g', 'Rent', 28, 622, 88, INK) + text('g', `Set of ${h}`, 602, 622, 80, INK, { a: 'end', w: 400 }) + text('s', s, 28, 790, z, INK) + (at ? rect(+(28 + pre).toFixed(1), 812, +wide('s', String(G.rent[at - 1]), z).toFixed(1), 12, MADDER) : ''); }
  const five = G.rent.length + (G.buildable ? 2 : 0);
  return rect(0, 0, 630, 880, PAPER) + rect(0, 0, 630, 268, col) + `<path class="foil" d="M0 278H630" stroke="${FOIL}" stroke-width="6"/>` + text('g', kind, 40, 66, fit('g', kind, 450, 38), on) + mark(groupMotif(g, on, 2.1), 554, 62, 78) + setName(name, 40, 84, 550, 184, 132, 2, on)
    + text('g', 'You have', 40, 336, 30, INK, { w: 400 }) + text('g', 'Rent', 590, 336, 30, INK, { w: 400, a: 'end' }) + `<path d="M40 352H590" stroke="${INK}" stroke-width="3"/>` + table(g, five > 4 ? 408 : 416, five > 4 ? 78 : 88, 44, true, held) + (G.buildable ? '' : text('g', 'No houses or hotels on this set.', 40, 768, 32, INK, { w: 400 })) + foot(end, INK, PAPER);
}
const centred = (s: string, y: number, max: number, col = INK) => text('s', s, 315, y, fit('s', s, 570, max), col, { a: 'middle' });
const payWorth = (v: number) => `Worth ${v} crore when you pay`;
/** Two ends, one for each colour. Turn it round to change which it counts as. */
function wild(c: Extract<Card, { kind: 'wild' }>, t: Tier, o: FaceOptions, id: string): string {
  const rule = 'Cannot be used to pay';
  if (c.any) { if (o.as) return deed(o.as, label(o.as), 0, 'Wild property', rule, t, o.held);
    const pic = flatPicture(c) + image(o.picture?.('wild-any'));
    if (t === 'tiny') return pic + band(610, 270) + centred('Wild', 808, 230);
    if (t === 'small') return pic + band(400, 480) + setName('Wild property', 28, 416, 574, 286, 168, 2, INK) + text('g', 'any colour', 28, 822, fit('g', 'any colour', 574, 104), INK);
    return pic + band(PIC, 440) + setName('Wild property', 40, 456, 550, 130, 118, 1, INK) + says('Use as any colour.', 640, 550, 44, 54) + foot(rule, INK, PAPER); }
  const [a, b] = c.groups as [Group, Group], order = o.as === b ? [b, a] as const : [a, b] as const;
  if (t === 'tiny') return o.as ? deed(o.as, '', c.value, '', '', t, o.held) + `<path d="M0 0H630L0 200z" fill="${GROUP_COLOUR[order[1]]}"/>` : order.map((g, i) => rect(0, i * 440, 630, 440, GROUP_COLOUR[g]) + mark(groupMotif(g, ON_COLOUR[g], 2.4), 315, i * 440 + 220, 330)).join('');
  const half = (g: Group, k: number) => { const on = ON_COLOUR[g], G = GROUP_INFO[g], held = k ? undefined : o.as && o.held;
    if (t === 'small') { const s = slashes(G.rent); return rect(0, 0, 630, 441, PAPER) + rect(0, 0, 630, 248, GROUP_COLOUR[g]) + text('s', `${c.value} Cr`, 28, 98, 108, on) + text('g', 'Wild', 602, 94, 80, on, { a: 'end' }) + text('s', G.label, 28, 212, fit('s', G.label, 574, 116), on) + text('g', 'Rent', 28, 318, 78, INK) + text('s', s, 28, 412, fit('s', s, 574, 92), INK); }
    const lead = G.size > 3 ? 43 : 50, y = 192 + (G.size < 3 ? 14 : 0); return rect(0, 0, 630, 441, PAPER) + rect(0, 0, 630, 134, GROUP_COLOUR[g]) + text('s', G.label, 40, 98, fit('s', G.label, 296, 100), on) + text('g', `Worth ${c.value} crore`, 590, 92, 33, on, { a: 'end' }) + table(g, y, lead, 34, false, held) + text('g', 'Wild property: use as', 40, 378, 31, INK, { w: 400 }) + text('g', either(order), 40, 419, 36, INK); };
  return clip(`${id}-w`, 'M0 0H630V880H0z', half(order[0], 0) + `<g transform="rotate(180 315 440)">${half(order[1], 1)}</g><path d="M0 440H630" stroke="${INK}" stroke-width="3" stroke-dasharray="12 9"/>`);
}
/** Picture, name, what it does, and what it is worth in the bank. */
function told(t: Tier, pic: string, c: Card, name: string, rule: string): string {
  if (t === 'small') return pic + worth(t, c.value, INK, PAPER) + band(400, 480) + setName(name, 28, 410, 574, 460, 176, 3, INK);
  return pic + worth(t, c.value, INK, PAPER) + band(PIC, 440) + setName(name, 40, 460, 550, 116, 112, 1, INK) + says(rule, 614, 550, 37, 46) + foot(`Or bank it for ${c.value} crore`, INK, PAPER);
}
function action(c: Extract<Card, { kind: 'action' }>, t: Tier, o: FaceOptions): string {
  const a = ACTION_INFO[c.action], strong = STRONG.has(c.action);
  if (t === 'tiny') return rect(0, 0, 630, 880, strong ? MADDER : CLOTH) + mark(ACTION_MOTIF[c.action](strong ? CLOTH : BLUE.has(c.action) ? INDIGO : MADDER, strong ? MADDER : CLOTH), 315, 300, 420) + band(610, 270, INK) + centred(`${c.value} Cr`, 806, 210, PAPER);
  return told(t, flatPicture(c) + image(o.picture?.(pictureKey(c))), c, a.label, a.text);
}
function rent(c: Extract<Card, { kind: 'rent' }>, t: Tier, o: FaceOptions): string {
  const flat = flatPicture(c), [a, b] = c.groups as [Group, Group], pic = flat + image(o.picture?.(pictureKey(c)));
  if (t === 'tiny') return flat + band(500, 380) + centred('Rent', 690, 220) + centred(`${c.value} Cr`, 836, 150);
  if (t === 'small') { const l = c.any ? ['any colour'] : [`${label(a)} or`, label(b)], z = Math.min(...l.map((s) => fit('g', s, 574, 98)));
    return pic + (c.any ? '' : ([[a, 158], [b, 472]] as const).map(([g, x]) => mark(groupMotif(g, ON_COLOUR[g], 2.4), x, 278, 180)).join('')) + worth(t, c.value, INK, PAPER) + band(400, 480) + text('s', 'Rent', 28, 562, 196, INK) + l.map((s, i) => text('g', s, 28, 696 + i * 112, z, INK)).join(''); }
  const names = c.any ? '' : ([[a, 40, 240], [b, 355, 472]] as const).map(([g, x, m]) => { const on = ON_COLOUR[g]; return mark(groupMotif(g, on, 1.9), m, 160, 136) + setName(label(g), x, 300, 240, 130, 84, 2, on); }).join('');
  return told(t, pic + names, c, c.any ? 'Rent: any colour' : 'Rent', rentRule(c));
}

/* ---- money ---- */
const fixed = (n: number) => +n.toFixed(1);
/** Eight petals, so a note never reads as a number in a circle. */
const cusp = (a: number) => .87 + .17 * Math.sqrt(Math.abs(Math.cos(4 * a)));
/** Engine turning: n closed waves, each a step further round. */
const rosette = (R: number, amp: number, lobes: number, n: number, sy: number, steps: number) => range(n).map((k) => 'M' + range(steps).map((i) => { const a = i / steps * Math.PI * 2, r = R * cusp(a) + amp * Math.sin(lobes * a + k / n * Math.PI * 2); return `${fixed(315 + r * Math.cos(a))} ${fixed(344 + sy * r * Math.sin(a))}`; }).join('L') + 'z').join('');
const noteCache = new Map<string, string>();
function engraving(v: number, t: Tier): string { const key = `${v}${t}`; let d = noteCache.get(key); if (d) return d;
  const step = t === 'full' ? 11 : 22, waves = range(Math.ceil(930 / step)).map((j) => { const y = j * step - 20; return `M-10 ${y}` + range(8).map((i) => `q20 ${fixed(-9 - 4 * Math.sin(j / 5))} 40 0t40 0`).join(''); }).join('');
  const n = t === 'full' ? 18 : 9, st = t === 'full' ? 320 : 208; d = `<path d="${waves}" opacity=".3"/><path d="${rosette(226, 26, 12 + v, n, 1.18, st)}${rosette(168, 24, 8 + v, n, 1.18, st)}" opacity=".75"/>`; noteCache.set(key, d); return d; }
function money(c: Extract<Card, { kind: 'money' }>, t: Tier): string { const v = c.value, k = NOTE_INK[v] ?? INK, dark = v === 10, ground = dark ? k : '#E9E0CB', ink = dark ? '#D8CBA9' : k, word = `${v} crore`;
  const plate = rect(0, 0, 630, 880, ground) + `<g fill="none" stroke="${ink}" stroke-width="${t === 'full' ? 1 : 1.8}">${engraving(v, t)}</g>` + `<path fill="${ground}" d="M${range(160).map((i) => { const a = i / 80 * Math.PI, q = 142 * cusp(a); return `${fixed(315 + q * Math.cos(a))} ${fixed(344 + 1.18 * q * Math.sin(a))}`; }).join('L')}z"/>`;
  if (t === 'tiny') return rect(0, 0, 630, 880, ground) + `<path d="M40 40H590V840H40z" fill="none" stroke="${ink}" stroke-width="14"/>` + text('s', v, 315, 500, v > 9 ? 430 : 520, ink, { a: 'middle' }) + centred('crore', 740, 210, ink);
  if (t === 'small') return plate + text('s', v, 325, 456, v > 9 ? 290 : 330, ink, { a: 'middle' }) + worth(t, v, ink, ground) + band(640, 240, ink) + text('s', word, 28, 806, fit('s', word, 574, 180), ground);
  return plate + text('s', v, 315, 344 + (v > 9 ? 82 : 92), v > 9 ? 240 : 270, ink, { a: 'middle' }) + worth(t, v, ink, ground) + band(650, 230, dark ? ink : PAPER) + `<path class="foil" d="M0 654H630" stroke="${FOIL}" stroke-width="6"/>` + text('s', word, 40, 768, 128, k) + text('g', 'Money. Put it in your bank.', 40, 832, 37, k); }

/** Every face is a rounded card with nothing outside it. size is the width in CSS pixels. */
export function renderFace(c: Card, size: number, o: FaceOptions = {}): string {
  const t = tierOf(size), id = `f-${c.id}-${t}${o.as ? `-${o.as}` : ''}${o.held ? `-${o.held}` : ''}`;
  const body = c.kind === 'property' ? deed(c.group, c.city, c.value, `${label(c.group)} property`, payWorth(c.value), t, o.held) : c.kind === 'wild' ? wild(c, t, o, id) : c.kind === 'action' ? action(c, t, o) : c.kind === 'rent' ? rent(c, t, o) : money(c, t);
  return shell(id, size, o.title ?? describe(c), body);
}
const ROUND = 'M30 0H600A30 30 0 0 1 630 30V850A30 30 0 0 1 600 880H30A30 30 0 0 1 0 850V30A30 30 0 0 1 30 0z';
const shell = (id: string, size: number, title: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" width="${size}" height="${+(size * 880 / 630).toFixed(2)}" role="img" aria-label="${title.replaceAll('"', '&quot;')}" style="display:block">${clip(id, ROUND, body)}</svg>`;

/** Jaali: eight-point stars and crosses, four to the width. Foil on indigo, the same either way up. */
export function renderBack(size: number): string { const T = 157.5, R = T / 2;  let d = '';
  const star = (x: number, y: number, s: number) => 'M' + range(16).map((i) => { const a = i * Math.PI / 8, r = (i % 2 ? .7654 : 1) * R * s; return `${fixed(x + r * Math.cos(a))} ${fixed(y + r * Math.sin(a))}`; }).join('L') + 'z';
  for (let j = -3; j <= 3; j++) for (let i = -2; i <= 2; i++) { const x = 315 + i * T, y = 440 + j * T; d += star(x, y, 1); if (i || j) d += star(x, y, .5); }
    const centre = `<path class="foil" fill="${FOIL}" fill-rule="evenodd" d="${star(315, 440, .62)}${star(315, 440, .36)}"/>`;
  return shell('f-back', size, 'Card back', rect(0, 0, 630, 880, INDIGO) + `<path class="foil" d="${d}" fill="none" stroke="${FOIL}" stroke-width="${size < 150 ? 8 : 5.500}" stroke-linejoin="miter"/>` + centre); }

/** Font faces. base is the URL the font files are served from, ending in a slash. */
export const FONT_CSS = (base: string) => ([['Libre Caslon Condensed', 700, 'libre-caslon-condensed'], ['Libre Franklin', 400, 'libre-franklin'], ['Libre Franklin', 700, 'libre-franklin']] as const).map(([f, w, s]) => `@font-face{font-family:"${f}";font-weight:${w};font-display:block;src:url("${base}${s}-latin-${w}-normal.woff2") format("woff2")}`).join('');
/** The names of the files in pics/. */
export { PICTURES } from './pictures.ts';
