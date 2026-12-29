/**
 * One template for all 106 faces. Units are tenths of a millimetre: the card is 630 x 880.
 * renderFace returns an <svg> string. Put FACE_DEFS once in the page before the first face.
 * size 'full' is the printed anatomy (brief 6.2). size 'small' is for widths under about 150 px.
 */
import { ACTION_INFO, GROUPS, GROUP_INFO } from '../../packages/contracts/src/cards.ts';
import type { ActionName, Card, Group } from '../../packages/contracts/src/cards.ts';
import { ICONS } from '../icons/icons.ts';
import { wordmark } from './marks.ts';
import { ARCHIVO, FRAUNCES } from './metrics.ts';
import { ACTION_SCENE, GROUP_SCENE } from './scenes.ts';
import { EDGE, GROUP_COLOUR, INDIGO, INK, NOTE, ON_COLOUR, PAPER } from './tokens.ts';

export interface FaceOptions {
  size?: 'full' | 'small';
  /** CSS width of the svg. */
  width?: number | string;
  /** Final illustration for a property or action card. Replaces the stand-in scene. */
  image?: string;
  /** Final illustrations by group, used by wild cards. */
  groupImages?: Partial<Record<Group, string>>;
  /** The group a wild currently counts as. The picture and stub shift to it. */
  as?: Group;
  /** Cards now held in this set. Marks that rung of the ladder. */
  held?: number;
  /** Point size of the city name on the full face. The brief says 11. */
  cityPt?: number;
}

const PT = 3.5278; // one point in card units
const CITY = 11 * PT;
const ACTION_NAME = 17 * PT;

type Fam = 's' | 'g';
interface T { s: number; f?: Fam; w?: number; a?: 'start' | 'middle' | 'end'; c?: string; ls?: number; opsz?: number; wd?: number }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const text = (x: number, y: number, str: string | number, o: T, extra = '') => {
  const f = o.f ?? 'g', w = o.w ?? 600;
  const v = f === 's' ? `'opsz' ${o.opsz ?? 36},'wght' ${w}` : `'wdth' ${o.wd ?? 100},'wght' ${w}`;
  return `<text x="${x}" y="${y}" font-family="${f === 's' ? 'Fraunces' : 'Archivo'}" font-size="${o.s}" font-weight="${w}" style="font-variation-settings:${v}" fill="${o.c ?? INK}"${o.a && o.a !== 'start' ? ` text-anchor="${o.a}"` : ''}${o.ls ? ` letter-spacing="${(o.ls * o.s).toFixed(2)}"` : ''}${extra}>${esc(String(str))}</text>`;
};
const widthOf = (str: string, f: Fam, size: number, ls = 0) =>
  [...str].reduce((n, ch) => n + ((f === 's' ? FRAUNCES : ARCHIVO)[ch] ?? 0.6) + ls, 0) * size;
const fit = (str: string, f: Fam, max: number, room: number, ls = 0) => Math.min(max, (max * room) / widthOf(str, f, max, ls));
const wrap = (str: string, size: number, room: number) => {
  const out: string[] = []; let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (widthOf(next, 'g', size) > room && line) { out.push(line); line = word; } else line = next;
  }
  return [...out, line];
};
/** Same number of lines, but no single word left alone on the last one. */
const balance = (str: string, size: number, room: number) => {
  const n = wrap(str, size, room).length;
  let w = room;
  while (w > 120 && wrap(str, size, w - 10).length === n) w -= 10;
  return wrap(str, size, Math.min(room, w + 14)).length === n ? wrap(str, size, w) : wrap(str, size, room);
};
const box = (x: number, y: number, w: number, h: number, f: string, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"${extra}/>`;
const icon = (g: Group, x: number, y: number, s: number, c: string) =>
  `<g transform="translate(${x} ${y}) scale(${s / 24})" fill="none" stroke="${c}" color="${c}" stroke-width="2">${ICONS[g]}</g>`;
const label = (g: Group) => GROUP_INFO[g].label.toUpperCase();

/** Value and Cr mark. Turned about the card centre for the two bottom corners. */
const corner = (x: number, v: number, c: string, turned = false) => {
  const g = text(x, 76, v, { s: 62, f: 's', w: 700, a: 'middle', c, opsz: 24 }) + text(x, 102, 'Cr', { s: 23, w: 700, a: 'middle', c });
  return turned ? `<g transform="rotate(180 315 440)">${g}</g>` : g;
};
/** Four corners: left pair sits on the stub, right pair on paper. */
const corners = (v: number, onTop: string, onBottom = onTop) =>
  corner(50, v, onTop) + corner(562, v, INK) + corner(580, v, onBottom, true) + corner(68, v, INK, true);

const slot = (x: number, y: number, w: number, h: number, ref: string, image?: string, focus = 240) => image
  ? `<image href="${esc(image)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`
  : (() => { const s = Math.max(w, h) / 480, W = w / s, H = h / s; const vx = Math.min(480 - W, Math.max(0, focus - W / 2));
    return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${vx} ${(480 - H) / 2} ${W} ${H}"><use href="#${ref}"/></svg>`; })();
/** Where the subject sits in each stand-in scene, for narrow crops. */
const FOCUS: Record<Group, number> = { mitti: 160, aasman: 390, gulabi: 240, santri: 150, laal: 240, peela: 246, hara: 250, gehra: 270, rail: 150, seva: 160 };

const pips = (cx: number, y: number, n: number, c: string, s = 1) =>
  Array.from({ length: n }, (_, i) => box(cx - (n * 13 - 4) * s / 2 + i * 13 * s, y, 9 * s, 13 * s, c)).join('');
/** Rent by cards held. The full-set rung is solid. */
const ladder = (g: Group, x: number, y: number, cell: number, h: number, size: number, o: { held?: number | undefined; tag?: boolean; on?: string; pip?: number } = {}) => {
  const { rent } = GROUP_INFO[g], line = o.on ?? INK, n = rent.length;
  return rent.map((amount, i) => {
    const full = i === n - 1, cx = x + i * cell + cell / 2;
    const bg = full ? (o.on ?? GROUP_COLOUR[g]) : 'none', fg = full ? (o.on ? GROUP_COLOUR[g] : ON_COLOUR[g]) : line;
    return (full ? box(x + i * cell, y, cell, h, bg) : '') + pips(cx, y + 13 * (o.pip ?? 1), i + 1, fg, o.pip ?? 1)
      + text(cx, y + h - (o.tag ? 32 : h * 0.14), amount, { s: size, f: 's', w: 650, a: 'middle', c: fg, opsz: 24 })
      + (o.tag && full ? text(cx, y + h - 11, 'FULL', { s: cell < 60 ? 15 : 17, w: 700, a: 'middle', c: fg, ls: 0.06 }) : '')
      + (o.held === i + 1 ? box(x + i * cell, y + h + 5, cell, 6, INK) : '');
  }).join('') + `<path d="M${x} ${y}H${x + n * cell}M${x} ${y + h}H${x + n * cell}" stroke="${line}" stroke-width="1.800" fill="none"/>`
    + rent.slice(1, -1).map((_, i) => `<path d="M${x + (i + 1) * cell} ${y}v${h}" stroke="${line}" stroke-width="1.200" opacity=".5"/>`).join('');
};
const foot = `<path d="M124 818H500" stroke="${INK}" stroke-width="1.800"/>` + wordmark(124, 829, 24, INK, 0.4);
const frame = `<rect x="101" y="112" width="489" height="478" fill="none" stroke="${INK}" stroke-width="1.800"/>`;
const spineWord = (word: string, x: number, y: number, size: number, c: string) =>
  text(0, 0, word, { s: size, w: 700, c, ls: 0.08, a: 'end' }, ` transform="translate(${x} ${y}) rotate(-90)"`);

/* ---- full size -------------------------------------------------------- */

function propertyFull(c: Extract<Card, { kind: 'property' }>, o: FaceOptions) {
  const g = c.group, on = ON_COLOUR[g];
  return box(0, 0, 101, 880, GROUP_COLOUR[g]) + icon(g, 21, 128, 58, on)
    + text(124, 79, label(g), { s: 36, w: 700, ls: 0.08 }) + slot(101, 112, 489, 478, `scene-${g}`, o.image) + frame
    + text(124, 645, c.city, { s: o.cityPt ? o.cityPt * PT : CITY, f: 's', w: 600 }) + ladder(g, 124, 672, 94, 118, 52, { held: o.held, tag: true }) + foot + corners(c.value, on);
}

function splitPicture(a: Group, b: Group, x: number, y: number, w: number, h: number, cut: number, o: FaceOptions, id: string, lean: number, gap: number) {
  const m = x + w * cut, top = m + lean, bot = m - lean;
  return `<clipPath id="${id}a"><path d="M${x} ${y}H${top}L${bot} ${y + h}H${x}z"/></clipPath><clipPath id="${id}b"><path d="M${top} ${y}H${x + w}V${y + h}H${bot}z"/></clipPath>`
    + `<g clip-path="url(#${id}a)">${slot(x, y, w * cut + lean, h, `scene-${a}`, o.groupImages?.[a], FOCUS[a])}</g>`
    + `<g clip-path="url(#${id}b)">${slot(bot, y, x + w - bot, h, `scene-${b}`, o.groupImages?.[b], FOCUS[b])}</g>`
    + `<path d="M${top} ${y}L${bot} ${y + h}" stroke="${PAPER}" stroke-width="${gap}"/>`;
}
/** In play, the group the wild counts as comes first and takes most of the card. */
const ordered = (groups: readonly Group[], as?: Group) => (as !== undefined && groups[1] === as ? [groups[1], groups[0]] : groups) as [Group, Group];
const cutFor = (o: FaceOptions) => (o.as === undefined ? 0.5 : 0.72);
const clipId = (c: Card, o: FaceOptions) => `${c.id}-${o.size ?? 'full'}-${o.as ?? 'x'}`;

function wildFull(c: Extract<Card, { kind: 'wild' }>, o: FaceOptions) {
  if (c.any) {
    const w = 489 / 5;
    const as = o.as;
    return (as ? box(0, 0, 101, 880, GROUP_COLOUR[as]) + icon(as, 21, 128, 58, ON_COLOUR[as]) : box(0, 0, 101, 880, INK) + GROUPS.map((g, i) => box(0, 124 + i * 63.2, 101, 63.2, GROUP_COLOUR[g]) + icon(g, 28, 133 + i * 63.2, 45, ON_COLOUR[g])).join(''))
      + text(124, 79, as ? `${label(as)} / ANY` : 'ANY GROUP', { s: 36, w: 700, ls: 0.08 })
      + GROUPS.map((g, i) => slot(101 + (i % 5) * w, 112 + (i > 4 ? 239 : 0), w, 239, `scene-${g}`, o.groupImages?.[g], FOCUS[g])).join('')
      + `<path d="${[1, 2, 3, 4].map((i) => `M${101 + i * w} 112v478`).join('')}M101 351h489" stroke="${PAPER}" stroke-width="5"/>` + frame
      + text(124, 652, 'Jugaad', { s: ACTION_NAME, f: 's', w: 600 }) + rules('Counts as one card of any group. Has no cash value and never pays a debt.') + foot + corners(0, as ? ON_COLOUR[as] : PAPER);
  }
  const [a, b] = ordered(c.groups, o.as), cut = cutFor(o), m = 880 * cut;
  return box(0, 0, 101, m, GROUP_COLOUR[a]) + box(0, m, 101, 880 - m, GROUP_COLOUR[b]) + box(0, m - 2.5, 101, 5, PAPER)
    + icon(a, 21, 128, 58, ON_COLOUR[a]) + icon(b, 21, 694, 58, ON_COLOUR[b])
    + text(124, 79, `${label(a)} / ${label(b)}`, { s: 34, w: 700, ls: 0.08, wd: 88 })
    + splitPicture(a, b, 101, 112, 489, 478, cut, o, clipId(c, o), 34, 7) + frame
    + text(124, 645, 'Jugaad', { s: CITY, f: 's', w: 600 })
    + ladder(a, 124, 672, 52, 118, 42, { tag: true, pip: 0.72 }) + ladder(b, 124 + GROUP_INFO[a].size * 52 + 14, 672, 52, 118, 42, { tag: true, pip: 0.72 })
    + foot + corners(c.value, ON_COLOUR[a], ON_COLOUR[b]);
}

const rules = (str: string) => balance(str, 28.5, 425).map((ln, i) => text(124, 696 + i * 34, ln, { s: 28.5, w: 500 })).join('');

function rentFull(c: Extract<Card, { kind: 'rent' }>) {
  const w = 489 / 2;
  const body = c.any
    ? GROUPS.map((g, i) => { const x = 101 + (i % 2) * w, y = 112 + Math.floor(i / 2) * 95.6; return box(x, y, w, 95.6, GROUP_COLOUR[g]) + icon(g, x + 20, y + 23, 50, ON_COLOUR[g]) + text(x + 86, y + 58, label(g), { s: 27, w: 700, ls: 0.08, c: ON_COLOUR[g] }); }).join('')
    : c.groups.map((g, i) => { const y = 112 + i * 239; return box(101, y, 489, 239, GROUP_COLOUR[g]) + icon(g, 124, y + 28, 88, ON_COLOUR[g]) + text(236, y + 88, label(g), { s: 46, w: 700, ls: 0.08, c: ON_COLOUR[g] }) + ladder(g, 236, y + 122, 80, 88, 44, { on: ON_COLOUR[g] }); }).join('');
  return box(0, 0, 101, 880, INK) + spineWord('RENT', 65, 134, 42, PAPER) + text(124, 79, c.any ? 'ONE PLAYER PAYS' : 'EVERYONE PAYS', { s: 31, w: 700, ls: 0.08, wd: 90 })
    + body + frame + text(124, 652, 'Rent', { s: ACTION_NAME, f: 's', w: 600 })
    + rules(c.any ? 'Name any group you own. One player of your choice pays you its rent.' : `Name ${GROUP_INFO[c.groups[0]!].label} or ${GROUP_INFO[c.groups[1]!].label}. Every other player pays you its rent.`)
    + foot + corners(c.value, PAPER);
}

function actionFull(c: Extract<Card, { kind: 'action' }>, o: FaceOptions) {
  const a = ACTION_INFO[c.action];
  return box(0, 0, 101, 880, INK) + spineWord(a.label.toUpperCase(), 65, 134, 42, PAPER) + text(124, 79, 'ACTION', { s: 36, w: 700, ls: 0.08 })
    + slot(101, 112, 489, 478, `act-${c.action}`, o.image) + frame + text(124, 652, a.label, { s: ACTION_NAME, f: 's', w: 600 }) + rules(a.text) + foot + corners(c.value, PAPER);
}

/* ---- money ------------------------------------------------------------ */

const WORDS: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 10: 'ten' };
const NOTES = [1, 2, 3, 4, 5, 10] as const;
/** Woven field. Two crossing families of waves; the denomination sets the frequency. */
function weave(v: number) {
  const k = 1.5 + Math.min(v, 6) * 0.5, d: string[] = [];
  for (const dir of [1, -1]) for (let j = -4; j < 66; j++) {
    let s = '';
    for (let i = 0; i <= 48; i++) {
      const x = 20 + (i / 48) * 590, t = (i / 48) * Math.PI * 2 * k;
      s += `${i ? 'L' : 'M'}${x.toFixed(0)} ${(j * 14 + dir * 26 * Math.sin(t) + 9 * Math.sin(t * 2 + j * 0.42)).toFixed(1)}`;
    }
    d.push(s);
  }
  return d.join('');
}
/** Engraved lozenge round the numeral, on the same 45 degrees as the back. Not a circle: see the style bible. */
function rosette(v: number) {
  const n = v === 10 ? 24 : v * 4 + 4, q = 1.22, d: string[] = [];
  for (let k = 0; k < 9; k++) {
    let s = '';
    for (let i = 0; i <= 360; i++) {
      const th = (i / 360) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      const lozenge = (Math.abs(cs) ** q + Math.abs(sn) ** q) ** (-1 / q);
      const rad = lozenge * (244 + 27 * Math.cos(n * th + (k * Math.PI * 2) / 9));
      s += `${i ? 'L' : 'M'}${(315 + rad * cs).toFixed(1)} ${(400 + rad * sn).toFixed(1)}`;
    }
    d.push(s + 'z');
  }
  return d.join('');
}
function money(c: Extract<Card, { kind: 'money' }>, small: boolean) {
  const v = c.value, big = v === 10, ground = big ? INDIGO : NOTE, fg = big ? NOTE : INK, serial = `No. ${c.id.slice(5).replace('-', '')}`;
  const line = big ? '#6F79A6' : '#A89A80';
  if (small) return box(0, 0, 630, 880, ground) + `<use href="#weave-${v}" stroke="${line}" stroke-width="5"/>`
    + box(0, 0, 176, 236, ground) + text(88, 140, v, { s: big ? 128 : 150, f: 's', w: 700, a: 'middle', c: fg, opsz: 14 }) + text(88, 204, 'Cr', { s: 56, w: 700, a: 'middle', c: fg })
    + box(70, 270, 490, 380, ground) + text(315, 600, v, { s: 400, f: 's', w: 650, a: 'middle', c: fg, opsz: 72 })
    + box(0, 700, 630, 180, ground) + `<path d="M0 700H630" stroke="${fg}" stroke-width="7"/>` + text(315, 814, `${WORDS[v]} crore`, { s: 88, f: 's', w: 600, a: 'middle', c: fg, opsz: 14 });
  const cn = (x: number, t = false) => (t ? '<g transform="rotate(180 315 440)">' : '') + box(x - 50, 14, 100, 104, ground) + corner(x, v, fg) + (t ? '</g>' : '');
  return box(0, 0, 630, 880, ground) + `<use href="#weave-${v}" stroke="${line}" stroke-width="1.500"/>`
    + `<path d="M315 118L597 400L315 682L33 400z" fill="${ground}"/><use href="#rose-${v}" stroke="${fg}" stroke-width="1.300"/>`
    + text(315, big ? 470 : 484, v, { s: big ? 200 : 240, f: 's', w: 600, a: 'middle', c: fg, opsz: 144 })
    + box(120, 716, 390, 144, ground) + `<path d="M120 716H510" stroke="${fg}" stroke-width="1.800"/>`
    + text(315, 776, `${WORDS[v]} crore`, { s: 48, f: 's', w: 600, a: 'middle', c: fg }) + wordmark(140, 806, 28, fg) + text(490, 829, serial, { s: 20, w: 600, a: 'end', c: fg, ls: 0.06 })
    + `<rect x="20" y="20" width="590" height="840" fill="none" stroke="${fg}" stroke-width="1.800"/>` + cn(70) + cn(560) + cn(70, true) + cn(560, true);
}

/* ---- small size: value, group, name. Nothing that would not survive. --- */

const stub = (v: number, c: string) => text(88, 140, v, { s: 150, f: 's', w: 700, a: 'middle', c, opsz: 14 }) + text(88, 204, 'Cr', { s: 56, w: 700, a: 'middle', c });
const top = (str: string) => text(200, 78, str, { s: fit(str, 'g', 68, 410, 0.08), w: 750, ls: 0.08 });
const name = (str: string, y = 742, max = 104) => text(28, y, str, { s: fit(str, 's', max, 540), f: 's', w: 650, opsz: 14 });
const smallRents = (g: Group, y: number, c: string, held?: number) => GROUP_INFO[g].rent.map((n, i, all) => {
  const full = i === all.length - 1, x = 28 + i * 96;
  return (full ? box(x, y - 62, 84, 80, GROUP_COLOUR[g]) : '') + text(x + 42, y, n, { s: 66, w: 700, a: 'middle', c: full ? ON_COLOUR[g] : c }) + (held === i + 1 ? box(x, y + 24, 84, 9, INK) : '');
}).join('');

function small(c: Exclude<Card, { kind: 'money' }>, o: FaceOptions) {
  const P = [176, 104, 454, 536] as const, B = 640;
  if (c.kind === 'property') {
    const g = c.group, on = ON_COLOUR[g];
    return box(0, 0, 176, B, GROUP_COLOUR[g]) + stub(c.value, on) + icon(g, 26, 262, 124, on) + top(label(g)) + slot(...P, `scene-${g}`, o.image, FOCUS[g]) + name(c.city) + smallRents(g, 842, INK, o.held);
  }
  if (c.kind === 'action') {
    const a = ACTION_INFO[c.action], word = a.label.toUpperCase();
    return box(0, 0, 176, B, INK) + stub(c.value, PAPER) + spineWord(word, 116, 240, fit(word, 'g', 78, 380, 0.08), PAPER) + top('ACTION') + slot(...P, `act-${c.action}`, o.image) + name(a.label, 790, 128);
  }
  if (c.any) {
    const tiles = GROUPS.map((g, i) => c.kind === 'rent'
      ? box(176 + (i % 2) * 227, 104 + Math.floor(i / 2) * 107.2, 227, 107.2, GROUP_COLOUR[g]) + icon(g, 176 + (i % 2) * 227 + 67, 104 + Math.floor(i / 2) * 107.2 + 8, 92, ON_COLOUR[g])
      : slot(176 + (i % 5) * 90.8, 104 + (i > 4 ? 268 : 0), 90.8, 268, `scene-${g}`, o.groupImages?.[g], FOCUS[g])).join('');
    const as = c.kind === 'wild' ? o.as : undefined;
    return box(0, 0, 176, B, as ? GROUP_COLOUR[as] : INK) + stub(c.value, as ? ON_COLOUR[as] : PAPER) + (as ? icon(as, 26, 262, 124, ON_COLOUR[as]) : c.kind === 'rent' ? spineWord('RENT', 116, 240, 78, PAPER) : GROUPS.map((g, i) => box(0, 230 + i * 41, 176, 41, GROUP_COLOUR[g])).join(''))
      + top(c.kind === 'rent' ? 'ONE PAYS' : as ? label(as) : 'ANY') + tiles + name(c.kind === 'rent' ? 'Rent' : 'Jugaad', 790, 128);
  }
  const [a, b] = c.kind === 'wild' ? ordered(c.groups, o.as) : (c.groups as [Group, Group]);
  if (c.kind === 'rent') return box(0, 0, 176, B, INK) + stub(c.value, PAPER) + spineWord('RENT', 116, 240, 78, PAPER) + top('ALL PAY')
    + [a, b].map((g, i) => box(176, 104 + i * 268, 454, 268, GROUP_COLOUR[g]) + icon(g, 325, 118 + i * 268, 156, ON_COLOUR[g]) + text(403, 344 + i * 268, label(g), { s: 66, w: 750, ls: 0.08, a: 'middle', c: ON_COLOUR[g] })).join('')
    + name('Rent', 790, 128);
  const cut = cutFor(o), m = 236 + (B - 236) * (cut === 0.5 ? 0.5 : 0.62);
  return box(0, 0, 176, m, GROUP_COLOUR[a]) + box(0, m, 176, B - m, GROUP_COLOUR[b]) + stub(c.value, ON_COLOUR[a])
    + icon(a, 26, Math.min(262, (236 + m) / 2 - 62), 124, ON_COLOUR[a]) + icon(b, 26, (m + B) / 2 - 62, 124, ON_COLOUR[b]) + top('JUGAAD')
    + splitPicture(a, b, ...P, cut, o, clipId(c, o), 34, 12)
    + [a, b].map((g, i) => box(0, B + 6 + i * 120, 630, 114, GROUP_COLOUR[g]) + text(28, B + 86 + i * 120, label(g), { s: 72, w: 750, ls: 0.08, c: ON_COLOUR[g] })
      + GROUP_INFO[g].rent.map((n, k, all) => text(606 - (all.length - 1 - k) * 58, B + 86 + i * 120, n, { s: 62, w: 650, a: 'end', c: ON_COLOUR[g] })).join('')).join('');
}

export function describe(c: Card): string {
  if (c.kind === 'money') return `${c.value} crore`;
  if (c.kind === 'property') return `${c.city}, ${GROUP_INFO[c.group].label}, worth ${c.value}`;
  if (c.kind === 'action') return `${ACTION_INFO[c.action].label}, worth ${c.value}. ${ACTION_INFO[c.action].text}`;
  const g = c.any ? 'any group' : c.groups.map((x) => GROUP_INFO[x].label).join(' or ');
  return `${c.kind === 'wild' ? 'Jugaad' : 'Rent'}, ${g}, worth ${c.value}`;
}

export function renderFace(c: Card, o: FaceOptions = {}): string {
  const isSmall = o.size === 'small';
  const body = c.kind === 'money' ? money(c, isSmall) : isSmall ? small(c, o)
    : c.kind === 'property' ? propertyFull(c, o) : c.kind === 'wild' ? wildFull(c, o) : c.kind === 'rent' ? rentFull(c) : actionFull(c, o);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" width="${o.width ?? '63mm'}" role="img" aria-label="${esc(describe(c)).replace(/"/g, '&quot;')}">`
    + `<g clip-path="url(#card-edge)">${box(0, 0, 630, 880, PAPER)}${body}<rect x="1.5" y="1.5" width="627" height="877" rx="28.5" fill="none" stroke="${EDGE}" stroke-width="${isSmall ? 5 : 3}"/></g></svg>`;
}

/** Shared scenes, note engraving and the card outline. One hidden svg per page. */
export const FACE_DEFS = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>`
  + `<clipPath id="card-edge"><rect width="630" height="880" rx="30"/></clipPath>`
  + GROUPS.map((g) => `<g id="scene-${g}">${GROUP_SCENE[g]()}</g>`).join('')
  + (Object.keys(ACTION_SCENE) as ActionName[]).map((a) => `<g id="act-${a}">${ACTION_SCENE[a]()}</g>`).join('')
  + NOTES.map((v) => `<path id="weave-${v}" fill="none" d="${weave(v)}"/><path id="rose-${v}" fill="none" d="${rosette(v)}"/>`).join('') + `</defs></svg>`;

export const FONT_CSS = (base: string) => `
@font-face{font-family:Fraunces;src:url(${base}fraunces-latin.woff2) format('woff2');font-weight:100 900;font-display:block}
@font-face{font-family:Archivo;src:url(${base}archivo-latin.woff2) format('woff2');font-weight:100 900;font-stretch:62% 125%;font-display:block}
@font-face{font-family:Fraunces;src:url(${base}fraunces-rupee.woff2) format('woff2');font-weight:100 900;unicode-range:U+20B9}
@font-face{font-family:Archivo;src:url(${base}archivo-rupee.woff2) format('woff2');font-weight:100 900;unicode-range:U+20B9}`;
