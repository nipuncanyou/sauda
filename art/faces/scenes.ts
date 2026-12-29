/**
 * STAND-IN ARTWORK. One flat vector scene per group and one per action card, 480 x 480.
 * They hold the picture slot, prove the composition and the crop, and are replaced by the
 * approved illustrations (see ../prompts.md). Flat fills only: no gradients, blurs or shadows.
 */
import type { ActionName, Group } from '../../packages/contracts/src/cards.ts';

const r = (x: number, y: number, w: number, h: number, f: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;
const p = (d: string, f: string) => `<path d="${d}" fill="${f}"/>`;
const c = (x: number, y: number, rad: number, f: string) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}"/>`;
const l = (d: string, s: string, w: number) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}"/>`;
const many = <T>(n: number, fn: (i: number) => T) => Array.from({ length: n }, (_, i) => fn(i));
const rep = (n: number, fn: (i: number) => string) => many(n, fn).join('');
/** Round-headed opening: x, y top of the straight part. */
const arch = (x: number, y: number, w: number, h: number, f: string) =>
  p(`M${x} ${y + h}V${y}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y + h}z`, f);
/** Pointed (Mughal) opening. */
const ogee = (x: number, y: number, w: number, h: number, f: string) =>
  p(`M${x} ${y + h}V${y + w * 0.55}C${x} ${y + w * 0.2} ${x + w * 0.4} ${y + w * 0.18} ${x + w / 2} ${y}C${x + w * 0.6} ${y + w * 0.18} ${x + w} ${y + w * 0.2} ${x + w} ${y + w * 0.55}V${y + h}z`, f);

function mitti() {
  const wall = '#B9683F', dark = '#5E2E1D', base = '#8C4A2F', plaster = '#D9A06F', sky = '#EBCFA4', road = '#C98E5E', leaf = '#66683A', leafD = '#4A4E2C';
  const brick = (x: number, y: number, n: number, m: number) =>
    rep(m, (j) => rep(n, (i) => r(x + i * 24 + (j % 2) * 12, y + j * 13, 20, 9, base)));
  return r(0, 0, 480, 480, sky) + c(120, 118, 46, '#F4E3C2')
    + p('M0 214H70V190H150V214H232V380H0z', '#D8AC7C')
    // main house
    + r(96, 176, 214, 206, wall) + r(86, 164, 234, 16, base) + r(96, 180, 214, 12, '#99522F')
    + r(110, 132, 60, 32, plaster) + r(104, 126, 72, 8, base)
    + brick(112, 208, 3, 4) + brick(214, 330, 3, 3)
    + r(200, 212, 74, 66, dark) + r(200, 212, 34, 66, plaster) + rep(5, (i) => r(204, 220 + i * 11, 26, 4, base)) + r(192, 278, 90, 8, base)
    + arch(126, 304, 54, 78, dark) + r(153, 278, 3, 104, base) + r(116, 380, 74, 8, plaster)
    // neem
    + p('M372 392L380 250L352 196L362 190L388 232L404 180L416 184L402 252L410 392z', dark)
    + [[330, 150, 52], [394, 112, 66], [450, 160, 56], [386, 176, 50], [316, 104, 34]].map(([x, y, q]) => c(x!, y!, q!, leafD)).join('')
    + [[322, 134, 40], [386, 92, 50], [444, 136, 40]].map(([x, y, q]) => c(x!, y!, q!, leaf)).join('')
    + r(0, 382, 480, 98, road) + p('M96 382H310L480 430V462L300 420z', '#A96A42') + r(0, 380, 480, 5, base)
    // scooter
    + `<g transform="translate(214 330)">` + c(18, 92, 21, dark) + c(18, 92, 8, plaster) + c(136, 92, 21, dark) + c(136, 92, 8, plaster)
    + p('M-4 86C-8 50 14 40 44 42L70 42C74 62 82 76 104 78L118 20L130 20L134 62C150 66 156 76 158 86L112 92H48C44 70 2 66 -4 86z', '#F0DDBB')
    + p('M0 30H66L70 42H8z', dark) + p('M112 8L142 2L144 8L128 14L130 24H118z', dark) + c(134, 28, 7, '#F7E9C9') + `</g>`;
}

function aasman() {
  const b = '#4A7C9B', d = '#25485E', m = '#86AABD', li = '#B5CDD6', sky = '#D9E4E3', stone = '#6D8FA0', wet = '#3A6580';
  const boat = (x: number, y: number, s: number, f: string, inn: string) => `<g transform="translate(${x} ${y}) scale(${s})">`
    + p('M0 0C30 34 60 44 110 44C160 44 200 34 236 -8C204 10 170 16 114 16C62 16 30 12 0 0z', f) + p('M14 9C50 24 80 26 114 26C160 26 194 18 220 6C196 14 160 17 114 17C70 17 38 14 14 9z', inn) + '</g>';
  return r(0, 0, 480, 480, sky) + c(132, 128, 40, '#F2E6CF')
    + p('M0 196L60 172L150 190L240 160L330 184L420 156L480 170V260H0z', li) + r(0, 208, 480, 12, sky)
    + p('M0 226L90 214L200 228L300 212L480 226V270H0z', m)
    + r(0, 250, 480, 230, b) + r(0, 250, 480, 8, li)
    + rep(9, (i) => r(20 + (i * 67) % 210, 274 + i * 22, 60 + (i * 31) % 80, 3, m)) + r(98, 262, 68, 4, '#F2E6CF') + r(110, 276, 44, 4, '#F2E6CF') + r(120, 292, 24, 4, '#F2E6CF')
    // riverside shrine and steps, one stone
    + p('M352 250V150C352 104 376 82 388 44C400 82 424 104 424 150V250z', stone) + p('M388 44C400 82 424 104 424 150V250H396V120z', wet) + c(388, 40, 7, d) + l('M388 34V10', d, 4) + p('M388 12L416 19L388 27z', '#C97B4A')
    + ogee(372, 186, 32, 64, d) + r(424, 196, 56, 54, stone) + r(418, 188, 62, 10, d) + arch(440, 222, 22, 28, d)
    + rep(8, (i) => p(`M${338 - i * 21} ${250 + i * 29}H480V${279 + i * 29}H${338 - i * 21}z`, i % 2 ? '#7E9DAB' : stone) + r(338 - i * 21, 250 + i * 29, 480, 5, '#C3D4D8'))
    + boat(24, 312, 0.72, d, '#C97B4A') + boat(-34, 398, 1.12, '#1E3B4D', '#D9B98C') + l('M126 414L196 316', '#1E3B4D', 5);
}

function gulabi() {
  const b = '#B5537A', d = '#5C2340', n = '#3E1A31', m = '#94406A', li = '#DB94AC', sky = '#E9B7B4', warm = '#F3BE6B';
  const win = (x: number, y: number, w: number, h: number, on = true) => ogee(x, y, w, h, on ? warm : n) + r(x + w / 2 - 1.5, y + 8, 3, h - 8, d);
  const balcony = (x: number, y: number, w: number) => r(x - 6, y, w + 12, 8, n) + rep(Math.floor(w / 13), (i) => r(x + 3 + i * 13, y + 8, 4, 28, n)) + r(x - 6, y + 34, w + 12, 9, n);
  return r(0, 0, 480, 480, sky) + r(0, 0, 480, 90, '#C98BA3') + c(262, 132, 20, '#F8E3CC')
    // far gate
    + p('M160 480V256H320V480z', m) + p('M206 256C206 214 230 206 240 184C250 206 274 214 274 256z', m) + c(240, 180, 5, m) + r(152, 250, 176, 10, d) + ogee(204, 296, 72, 184, d) + ogee(214, 318, 52, 162, warm)
    // left side of the lane
    + p('M0 0H128L176 150V480H0z', b) + p('M128 0L176 150V480H150V150z', d) + win(26, 40, 60, 84) + balcony(20, 118, 78) + win(26, 226, 60, 92) + balcony(20, 312, 78) + r(0, 188, 150, 7, d) + arch(34, 404, 58, 76, n)
    // right side
    + p('M480 0H372L316 170V480H480z', '#A2476F') + p('M372 0L316 170V480H340V170z', d) + win(386, 74, 58, 84, true) + balcony(378, 152, 78) + win(386, 254, 58, 88, false) + balcony(378, 338, 78) + r(340, 214, 140, 7, d) + arch(392, 424, 54, 56, warm)
    // lane and cloth
    + p('M150 480L206 408H276L340 480z', n)
    + l('M98 86Q236 130 378 92', n, 3) + p('M142 98L190 106L186 176L138 166z', '#F2D9C9') + p('M206 108L262 110V194L206 190z', '#D9822F') + p('M280 109L326 103L330 160L282 168z', li)
    + l('M98 268Q240 312 378 286', n, 3) + p('M190 289L232 294L230 336L188 330z', li) + p('M246 295L294 296V346H246z', '#F2D9C9')
    // kite
    + `<g transform="translate(228 44) rotate(24)">` + p('M0 -26L20 0L0 28L-20 0z', '#C73E3A') + l('M0 28C10 46 -8 56 4 74', n, 2.5) + '</g>';
}

function santri() {
  const b = '#C1652B', d = '#5B2A12', dk = '#7E3E18', cream = '#F3DDB6', gold = '#E9A94B', sky = '#F0C98A';
  const awn = (x: number, y: number, w: number, h: number, a: string, e: string, n: number) =>
    rep(n, (i) => p(`M${x + 26 + (i * (w - 52)) / n} ${y}h${(w - 52) / n}L${x + ((i + 1) * w) / n} ${y + h}v18h${-w / n}v-18z`, i % 2 ? a : e));
  const pile = (x: number, y: number, n: number, rad: number, f: string, g: string) =>
    rep(n, (row) => rep(n - row, (i) => c(x + row * rad + i * rad * 2, y - row * rad * 1.7, rad, (i + row) % 3 ? f : g)));
  const crate = (x: number, y: number, w: number) => r(x, y, w, 52, dk) + r(x, y + 4, w, 12, '#B87A43') + r(x, y + 22, w, 12, '#B87A43') + r(x, y + 40, w, 12, '#9A5E2E');
  return r(0, 0, 480, 480, sky) + c(330, 96, 50, '#FAE7BF')
    + p('M0 120H90V84H170V120H260V150H480V480H0z', '#D9954F') + rep(5, (i) => arch(20 + i * 98, 176, 40, 60, dk))
    + r(0, 236, 480, 160, d)
    + awn(-20, 156, 262, 66, b, cream, 8) + awn(236, 186, 270, 62, '#8E3B22', gold, 8)
    + r(8, 222, 7, 180, dk) + r(232, 222, 7, 180, dk) + r(462, 248, 7, 160, dk)
    + r(60, 238, 3, 24, cream) + c(61, 270, 11, '#FBE7B4') + r(354, 262, 3, 20, cream) + c(355, 290, 11, '#FBE7B4')
    + r(0, 396, 480, 84, '#D08A48')
    + pile(36, 336, 5, 15, '#E27A24', '#F09A3E') + crate(14, 350, 172)
    + pile(262, 352, 4, 14, '#A9B34A', '#7F8C35') + crate(244, 364, 126)
    + pile(396, 356, 3, 15, '#B8322B', '#D6503C') + crate(378, 368, 102)
    // cycle cart, foreground
    + r(110, 402, 214, 12, d) + p('M324 402L388 380V390L324 414z', d) + pile(140, 390, 4, 13, '#F0B23E', '#E27A24') + pile(252, 390, 3, 13, '#E27A24', '#F09A3E')
    + [[160, 446], [292, 446]].map(([x, y]) => `<g transform="translate(${x} ${y})"><circle r="32" fill="none" stroke="${d}" stroke-width="6"/>` + rep(6, (i) => `<path d="M0 -30V30" stroke="${d}" stroke-width="2.5" transform="rotate(${i * 30})"/>`) + c(0, 0, 6, d) + '</g>').join('');
}

function laal() {
  const b = '#A83232', d = '#571618', m = '#842426', li = '#CB5A47', hi = '#E08A67', sky = '#F1C69C';
  const merlon = (x: number, y: number, w: number, f: string) => p(`M${x} ${y}v-22C${x} ${y - 36} ${x + w * 0.42} ${y - 36} ${x + w / 2} ${y - 50}C${x + w * 0.58} ${y - 36} ${x + w} ${y - 36} ${x + w} ${y - 22}v22z`, f);
  const course = (x: number, w: number, y0: number, n: number, f: string) => rep(n, (i) => r(x, y0 + i * 32, w, 2.5, f));
  return r(0, 0, 480, 480, sky) + c(86, 120, 44, '#FBE6C2')
    + p('M0 250L70 226L150 246V400H0z', '#D98F6C')
    // curtain wall right, shaded
    + r(330, 196, 150, 220, m) + rep(4, (i) => merlon(334 + i * 38, 198, 32, m)) + course(330, 150, 228, 6, d)
    // left bastion
    + p('M8 416L22 214H132L146 416z', b) + p('M22 214H60L50 416H8z', li) + r(14, 200, 126, 16, m) + rep(4, (i) => merlon(16 + i * 31, 202, 27, i < 1 ? li : b)) + course(20, 116, 246, 5, m)
    // gate tower
    + r(140, 150, 206, 266, b) + r(140, 150, 58, 266, li) + r(130, 132, 226, 20, m) + rep(6, (i) => merlon(132 + i * 37, 134, 32, i < 2 ? hi : li))
    + ogee(184, 196, 118, 220, d) + ogee(200, 226, 86, 190, '#3A0E12') + p('M200 300L286 270V416H200z', '#2A0A0E')
    + r(152, 196, 18, 34, d) + r(316, 196, 18, 34, d) + r(152, 262, 18, 34, d) + r(316, 262, 18, 34, d)
    // chhatris
    + [158, 296].map((x) => r(x, 74, 4, 24, m) + r(x + 28, 74, 4, 24, m) + p(`M${x - 6} 76C${x - 4} 52 ${x + 12} 50 ${x + 16} 36C${x + 20} 50 ${x + 36} 52 ${x + 38} 76z`, li) + r(x - 8, 74, 48, 5, m) + r(x - 6, 96, 44, 6, m)).join('')
    + r(0, 414, 480, 66, '#D07E58') + p('M146 414H480V480H300z', d) + p('M200 414H286L330 480H232z', '#E9A77B');
}

function peela() {
  const b = '#C9A227', d = '#4A3A12', m = '#9A7A1C', li = '#E6CC74', pale = '#F3E6B6', sky = '#EFD9A0', leaf = '#6F7336';
  const bay = (x: number, y0: number, y1: number, w: number) => r(x, y0, w, y1 - y0, d) + p(`M${x} ${y0}a${w / 2} ${w / 2.4} 0 0 1 ${w} 0z`, d);
  return r(0, 0, 480, 480, sky) + c(236, 150, 42, '#FBF0CC')
    // left facade
    + p('M0 40L150 128V404H0z', b) + p('M0 26L158 122V138L0 50z', pale) + p('M0 214L150 246V256L0 230z', pale)
    + bay(18, 104, 200, 32) + bay(68, 130, 210, 26) + bay(110, 150, 220, 20) + bay(18, 274, 404, 34) + bay(68, 284, 404, 28) + bay(112, 292, 404, 22)
    + p('M4 60h8v350h-8zM56 88h7v320h-7zM100 114h6v294h-6z', li)
    // right facade, in shade
    + p('M480 60L338 146V404H480z', m) + p('M480 46L330 138V154L480 72z', li) + p('M480 226L338 254V262L480 242z', li)
    + bay(434, 124, 208, 28) + bay(388, 148, 216, 24) + bay(350, 166, 222, 18) + bay(434, 284, 404, 30) + bay(388, 292, 404, 24) + bay(350, 298, 404, 18)
    // trees
    + r(164, 296, 7, 108, d) + c(166, 262, 36, leaf) + c(182, 236, 24, leaf) + r(318, 300, 7, 104, d) + c(320, 270, 32, leaf) + c(306, 246, 22, leaf)
    + p('M0 404H480V480H0z', '#B08D34') + p('M206 404L120 480H146L222 404zM272 404L352 480H378L288 404z', d) + p('M212 404L140 480H146L217 404zM277 404L358 480H364L283 404z', pale)
    // wires and tram
    + l('M0 14L246 206M480 26L246 206', d, 3) + l('M246 204L232 236L256 236', d, 4)
    + r(186, 236, 122, 14, d) + p('M180 250H314V404C314 418 306 424 296 424H198C188 424 180 418 180 404z', pale) + r(180, 344, 134, 32, '#A5522E') + r(180, 338, 134, 5, d)
    + r(192, 264, 34, 60, d) + r(231, 264, 34, 60, d) + r(270, 264, 34, 60, d) + r(196, 268, 26, 24, li) + r(235, 268, 26, 24, li) + r(274, 268, 26, 24, li)
    + c(247, 361, 13, d) + c(247, 361, 9, '#FFF3C4') + r(192, 392, 110, 8, d) + r(204, 424, 88, 10, d);
}

function hara() {
  const b = '#2F6B4F', d = '#163A2B', m = '#4B8A69', li = '#8DB9A0', sky = '#D5E1D5', glass = '#A9CBBB';
  const tower = (x: number, y: number, w: number, base: number, f: string, g: string, cols: number, gap: number) =>
    r(x, y, w, base - y, f) + rep(Math.floor((base - y - 14) / gap), (j) => rep(cols, (i) => r(x + 8 + i * ((w - 12) / cols), y + 12 + j * gap, (w - 12) / cols - 4, gap - 7, (i * 3 + j * 5) % 11 === 0 ? '#F0E3B2' : g)));
  const canopy = (pts: number[][], f: string) => pts.map(([x, y, q]) => c(x!, y!, q!, f)).join('');
  return r(0, 0, 480, 480, sky) + p('M0 60H210V74H60V88H0zM260 104H480V118H330V132H260z', '#E8EDE2') + p('M120 150H260V160H120z', '#E8EDE2')
    + tower(18, 170, 74, 380, li, '#BCD5C6', 4, 20) + tower(394, 146, 76, 380, li, '#BCD5C6', 4, 20)
    + tower(110, 84, 92, 390, b, m, 4, 24) + p('M110 84L202 52V84z', b)
    + tower(300, 116, 84, 390, m, glass, 3, 22) + r(334, 84, 6, 34, m)
    + tower(208, 34, 82, 390, d, b, 4, 22) + r(222, 20, 54, 14, d)
    + canopy([[10, 350, 44], [86, 338, 48], [160, 352, 42], [236, 336, 52], [316, 350, 44], [392, 336, 50], [466, 352, 44]], m)
    + canopy([[40, 388, 48], [120, 378, 46], [196, 392, 44], [276, 380, 50], [356, 390, 46], [440, 382, 50]], b)
    + canopy([[0, 420, 40], [70, 418, 34], [330, 424, 36], [404, 420, 40], [476, 424, 36], [180, 426, 30], [250, 424, 34]], d)
    + r(0, 424, 480, 56, '#7E9A8A') + r(0, 420, 480, 7, d)
    + p('M60 444H400C420 444 420 468 390 468H90C50 468 40 444 60 444z', sky) + r(214, 444, 50, 24, b) + r(136, 444, 44, 24, li) + r(304, 444, 40, 24, li);
}

function gehra() {
  const b = '#1F3A5F', d = '#12233C', m = '#3A5E8A', li = '#7F9FBF', sky = '#6E8FB3', lit = '#F4C877';
  const blk = (x: number, y: number, w: number, f: string, seed: number) => r(x, y, w, 300 - y, f)
    + rep(Math.floor((286 - y) / 14), (j) => rep(Math.floor((w - 6) / 11), (i) => ((i * 7 + j * 5 + seed) % 4 === 0 ? r(x + 6 + i * 11, y + 9 + j * 14, 5, 7, lit) : '')));
  return r(0, 0, 480, 480, sky) + r(0, 0, 480, 88, m) + r(0, 206, 480, 100, '#A9B6C6') + r(0, 246, 480, 60, '#D9B9A0') + c(94, 74, 15, '#EDE6D4')
    + blk(0, 214, 36, m, 1) + blk(30, 176, 30, b, 2) + blk(64, 226, 40, m, 0) + blk(108, 196, 28, b, 3) + blk(140, 236, 44, m, 2) + blk(384, 224, 34, m, 1) + blk(412, 186, 30, b, 0) + blk(446, 210, 34, m, 3)
    + r(0, 298, 480, 182, b) + rep(12, (i) => r((i * 83) % 420, 326 + i * 13, 40 + (i * 37) % 90, 3, m))
    + [[42, 40], [74, 24], [120, 52], [160, 28], [402, 34], [426, 50], [458, 26]].map(([x, h]) => r(x!, 306, 4, h!, lit)).join('')
    // cable-stayed span
    + rep(9, (i) => l(`M270 ${62 + i * 13}L${22 + i * 27} 318M270 ${62 + i * 13}L${518 - i * 27} 318`, '#E6E1D2', 2))
    + p('M262 40H278L284 150L312 318L304 470H284L290 322L270 214L250 322L256 470H236L228 318L256 150z', d) + p('M262 40H270V214L250 322L256 470H236L228 318L256 150z', '#0C1A2E') + r(250, 246, 40, 8, d)
    + r(0, 314, 480, 14, d) + r(0, 310, 480, 4, li) + rep(10, (i) => r(24 + i * 48, 296, 2.5, 14, d) + c(25 + i * 48, 295, 4, lit))
    + r(60, 328, 14, 44, d) + r(410, 328, 14, 44, d) + r(262, 40, 16, 5, '#C7473C');
}

function rail() {
  const b = '#4A4A4A', d = '#232425', m = '#74777A', li = '#A9ADAF', sky = '#D3D3CD', w = '#ECE8DF', acc = '#B5532F';
  return r(0, 0, 480, 480, sky) + p('M0 150L90 112L190 146L300 96L400 140L480 116V260H0z', '#BDBFBC') + p('M0 196L130 168L260 200L380 172L480 194V280H0z', li)
    + p('M196 60H480V76H250V92H196zM300 92H480V104H300z', w)
    // river, long exposure
    + r(0, 330, 480, 150, m) + rep(11, (i) => r((i * 97) % 260 - 40, 344 + i * 13, 180 + (i * 53) % 200, i % 3 ? 3 : 6, i % 2 ? li : '#8E9295'))
    // piers
    + [28, 188, 348].map((x) => p(`M${x} 292H${x + 58}L${x + 66} 480H${x - 8}z`, b) + p(`M${x + 34} 292H${x + 58}L${x + 66} 480H${x + 38}z`, d) + r(x - 8, 288, 74, 12, d)).join('')
    // train
    + p('M480 148H150C112 148 82 176 62 218C58 228 62 234 72 234H480z', w) + p('M66 210L62 218C58 228 62 234 72 234H480V210z', acc) + p('M146 160H112C102 168 92 180 84 194H146z', d)
    + rep(7, (i) => r(172 + i * 46, 164, 34, 26, d)) + r(160, 148, 4, 86, m) + r(330, 148, 5, 86, m) + r(150, 138, 330, 10, b) + c(80, 218, 5, '#FBE7B4')
    + l('M232 138L250 118L268 138M236 118H266', d, 3) + r(0, 96, 480, 2.5, b)
    // girder
    + r(0, 234, 480, 12, d) + r(0, 280, 480, 12, d) + rep(12, (i) => l(`M${i * 42 - 8} 246L${i * 42 + 13} 280L${i * 42 + 34} 246`, d, 6)) + [10, 458].map((x) => r(x, 80, 7, 156, b)).join('');
}

function seva() {
  const b = '#2E7D74', d = '#123B38', m = '#5A9A91', li = '#9CC1B8', sky = '#BFD3CC', roof = '#C6B79C', roofD = '#8F8068';
  return r(0, 0, 480, 480, sky)
    // monsoon cloud, stacked flat
    + p('M0 0H480V92C450 112 420 92 392 104C350 126 316 96 280 108C232 128 196 96 150 112C104 126 60 100 0 118z', '#4F7B77') + p('M0 0H480V48C430 70 392 44 340 58C280 74 230 44 170 60C110 74 60 50 0 66z', '#365E5B')
    + rep(20, (i) => l(`M${(i * 53) % 500} ${120 + (i * 37) % 190}l-14 44`, '#E4ECE4', 2.5))
    + p('M0 330H60V300H120V330H190V310H260V340H480V400H0z', m)
    // pylon
    + `<g transform="translate(150 0)">` + l('M-54 372L-14 132L0 92L14 132L54 372M-14 132H14M-24 190H24M-34 252H34M-44 312H44M-14 132L24 190L-34 252L44 312L-54 372M14 132L-24 190L34 252L-44 312L54 372', d, 5)
    + p('M-78 150L0 136L78 150V156H-78zM-64 206L0 192L64 206V212H-64z', d) + [-76, -40, 40, 76].map((x) => r(x - 3, 154, 6, 16, d)).join('') + [-62, 62].map((x) => r(x - 3, 210, 6, 16, d)).join('') + '</g>'
    + l('M0 128Q40 160 74 170Q150 214 226 170Q350 214 480 134M0 176Q40 206 88 226M212 226Q340 266 480 196M0 150Q56 182 110 170M190 170Q320 206 480 158', d, 2.5)
    // roof and tank
    + r(0, 372, 480, 108, roof) + r(0, 372, 480, 12, '#E2D6BC') + r(0, 384, 480, 7, roofD) + p('M250 440H480V480H210z', roofD)
    + r(290, 330, 10, 104, d) + r(430, 330, 10, 104, d) + l('M295 336L435 430M435 336L295 430', d, 4) + r(276, 322, 178, 12, d)
    + p('M288 322V214C288 200 300 194 320 190L336 172H394L410 190C430 194 442 200 442 214V322z', b) + p('M404 190H410C430 194 442 200 442 214V322H404z', '#1F5D56') + r(334, 160, 62, 14, '#1F5D56') + rep(4, (i) => r(288, 220 + i * 26, 154, 5, i ? '#1F5D56' : li))
    + l('M288 306H252V480', '#E2D6BC', 7) + r(238, 402, 28, 8, d);
}

/* Action pictures: one object, one table, hard light from the upper left. Ground is walnut or cotton. */
const cloth = '#D9CBB2', clothD = '#B9A788', ink = '#1E1A18', brass = '#B78B32', brassL = '#DDB964', brassD = '#7C5B1C', red = '#A5342A', indigo = '#27325F', wood = '#5A3A26', woodD = '#3B2417', paper = '#EFE6D3';

function kabza() { // shutter, chain, brass padlock
  return r(0, 0, 480, 480, '#566268') + rep(16, (i) => r(0, i * 30, 480, 5, '#3B454A') + r(0, i * 30 + 5, 480, 4, '#7E8A8F')) + r(0, 0, 40, 480, woodD) + r(440, 0, 40, 480, woodD)
    + p('M170 290L440 430V480H300z', '#3B454A')
    + rep(6, (i) => `<g transform="translate(${52 + i * 38} ${188 - (i % 2) * 2 + i * 6}) rotate(${i % 2 ? 0 : 10})"><rect x="0" y="0" width="46" height="24" rx="12" fill="none" stroke="${ink}" stroke-width="9"/></g>`) + rep(4, (i) => `<g transform="translate(${290 + i * 38} ${212 - i * 8})"><rect width="46" height="24" rx="12" fill="none" stroke="${ink}" stroke-width="9"/></g>`)
    + l('M182 236V176C182 104 298 104 298 176V236', '#C9CCC8', 24) + l('M190 236V178C190 116 290 116 290 178V236', '#8E9592', 5)
    + r(142, 226, 196, 158, brass) + r(142, 226, 40, 158, brassL) + r(142, 366, 196, 18, brassD) + r(142, 226, 196, 10, brassL) + c(240, 292, 19, ink) + p('M231 298H249L256 346H224z', ink);
}
function nahi() { // a closed door, bolted across
  return r(0, 0, 480, 480, '#CDB48E') + rep(6, (j) => rep(5, (i) => r(i * 104 - (j % 2) * 52, j * 84, 100, 3, clothD)))
    + r(74, 24, 332, 456, woodD) + r(96, 46, 142, 434, red) + r(242, 46, 142, 434, '#8C2920') + r(236, 46, 8, 434, ink)
    + [96, 242].map((x) => [66, 176, 330].map((y, i) => r(x + 16, y, 110, i === 0 ? 90 : 120, i % 2 ? '#74211A' : '#74211A') + r(x + 24, y + 8, 94, i === 0 ? 74 : 104, x === 96 ? '#B8443A' : '#992F26')).join('')).join('')
    + r(48, 262, 384, 42, wood) + r(48, 262, 384, 9, '#8A5E3E') + r(48, 298, 384, 6, woodD) + [112, 340].map((x) => r(x, 246, 30, 74, brass) + r(x, 246, 9, 74, brassL) + c(x + 15, 256, 4, brassD) + c(x + 15, 310, 4, brassD)).join('');
}
function chori() { // key rack, one missing
  const key = (x: number) => `<g transform="translate(${x} 176)"><circle cy="34" r="26" fill="none" stroke="${brass}" stroke-width="13"/>` + r(-7, 58, 14, 122, brass) + r(-7, 58, 5, 122, brassL) + r(7, 136, 24, 12, brass) + r(7, 160, 17, 12, brass) + '</g>';
  return r(0, 0, 480, 480, indigo) + p('M0 0H480V86L0 250z', '#39467A') + r(40, 104, 400, 64, wood) + r(40, 104, 400, 10, '#8A5E3E') + r(40, 160, 400, 8, woodD)
    + [96, 192, 288, 384].map((x) => r(x - 5, 136, 10, 44, brassL)).join('') + key(96) + key(192) + key(384)
    + `<g transform="translate(288 176)"><circle cy="34" r="26" fill="none" stroke="#1B2347" stroke-width="13"/>` + r(-7, 58, 14, 122, '#1B2347') + r(7, 136, 24, 12, '#1B2347') + r(7, 160, 17, 12, '#1B2347') + '</g>'
    + r(0, 424, 480, 56, '#1B2347');
}
function adlaBadli() { // two folded deeds trading places on a cotton cloth
  const deed = (t: string, f: string, e: string) => `<g transform="${t}">` + p('M-86 -58H86V58H-86z', paper) + p('M-86 -58H-52V58H-86z', f) + r(-34, -34, 98, 7, clothD) + r(-34, -14, 76, 7, clothD) + r(-34, 6, 88, 7, clothD) + c(50, 34, 15, e) + '</g>';
  return r(0, 0, 480, 480, cloth) + rep(9, (i) => r(0, i * 56, 480, 3, clothD) + r(i * 56, 0, 3, 480, clothD))
    + p('M66 214C66 92 214 50 330 92L342 60L414 126L320 164L322 128C230 96 118 128 106 214z', red) + p('M414 266C414 388 266 430 150 388L138 420L66 354L160 316L158 352C250 384 362 352 374 266z', indigo)
    + deed('translate(150 246) rotate(-8)', '#2F6B4F', red) + deed('translate(330 236) rotate(7)', '#C1652B', indigo);
}
function vasooli() { // red cloth ledger, brass scale weight
  return r(0, 0, 480, 480, wood) + rep(7, (i) => r(0, i * 72, 480, 4, woodD)) + p('M92 366L396 420L480 480H190z', woodD)
    + p('M70 122L330 82L414 330L128 388z', '#7A1F1A') + p('M82 116L330 78L404 312L134 364z', red) + p('M128 388L134 364L404 312L414 330z', paper) + p('M131 376L409 321', 'none') + l('M131 377L410 322', clothD, 3)
    + p('M82 116L112 111L166 358L134 364z', '#C24A3D') + l('M150 104L206 350', brassL, 5) + l('M284 85L356 321', brassL, 5) + p('M196 172L292 156L312 222L214 240z', paper) + l('M214 192L282 180M220 212L288 200', ink, 4)
    + c(372, 366, 52, brassD) + c(366, 358, 52, brass) + c(366, 358, 36, brassL) + c(366, 358, 28, brass) + c(366, 358, 9, brassD);
}
function shagun() { // gift envelope with a plain brass disc and marigolds
  const mg = (x: number, y: number, s: number) => rep(12, (i) => `<circle r="${11 * s}" cx="${x + Math.round(Math.cos((i * Math.PI) / 6) * 24 * s)}" cy="${y + Math.round(Math.sin((i * Math.PI) / 6) * 24 * s)}" fill="#D9822F"/>`) + c(x, y, 24 * s, '#E9A02F') + rep(8, (i) => c(x + Math.cos((i * Math.PI) / 4) * 13 * s, y + Math.sin((i * Math.PI) / 4) * 13 * s, 6 * s, '#D9822F')) + c(x, y, 7 * s, '#B8611B');
  return r(0, 0, 480, 480, '#D8A7A0') + p('M110 330L420 300L480 380V480H200z', '#B97F7A')
    + `<g transform="rotate(-9 240 240)">` + r(76, 128, 328, 214, '#B02A3C') + r(76, 128, 328, 12, brassL) + r(76, 330, 328, 12, brassL) + p('M76 140L240 250L404 140z', '#8E1F30') + l('M76 140L240 250L404 140', brassL, 5)
    + rep(9, (i) => p(`M${104 + i * 34} 306l8 -10l8 10l-8 10z`, brassL)) + c(240, 240, 35, brassD) + c(238, 237, 34, brass) + c(238, 237, 25, brassL) + '</g>'
    + mg(104, 388, 1.25) + mg(172, 420, 1) + mg(398, 96, 1.15);
}
function chalo() { // roadside milestone, road running on
  return r(0, 0, 480, 480, '#E7CFA2') + c(346, 128, 38, '#F8ECCB') + p('M0 208L110 160L220 200L330 170L480 206V270H0z', '#B7A27B') + r(0, 246, 480, 234, '#9C8B4F')
    + p('M300 246H318L480 420V480H168z', '#4B4744') + p('M307 252H311L312 276H305zM300 292H314L316 326H292zM282 348H318L324 400H262zM244 430H330L336 480H214z', '#EBDCB4')
    + p('M70 420L214 420L330 470H120z', '#6E6237')
    + p('M62 424V232C62 160 210 160 210 232V424z', '#EFE4CB') + p('M62 262V232C62 160 210 160 210 232V262z', '#D7A229') + p('M184 424V196C200 204 210 216 210 232V424z', '#CDBE9F') + p('M184 262V196C200 204 210 216 210 232V262z', '#A97B18')
    + p('M88 318H140V296L178 332L140 368V346H88z', ink) + r(50, 416, 172, 14, '#6E6237')
    + [22, 236, 262, 40].map((x, i) => p(`M${x} 440l-8 -34l12 22l4 -34l6 36l12 -22l-8 32z`, i % 2 ? '#7A7038' : '#6E6237')).join('');
}
function makan() { // small flat-roofed plaster house, blue door
  return r(0, 0, 480, 480, '#B9CBD0') + c(392, 88, 30, '#F3E7CB') + r(0, 372, 480, 108, '#C39A6B') + p('M356 372H372L480 420V460z', '#9A7348') + p('M112 392H372L480 446V480H240z', '#9A7348')
    + r(112, 168, 260, 218, '#E8C79A') + r(290, 168, 82, 218, '#C99F6C') + r(100, 150, 284, 20, '#B5703F') + r(112, 128, 14, 24, '#C99F6C') + r(238, 128, 14, 24, '#C99F6C') + r(358, 128, 14, 24, '#C99F6C') + r(112, 132, 260, 7, '#B5703F')
    + r(270, 76, 64, 52, '#33413F') + r(264, 70, 76, 9, '#4C5D5A') + r(270, 96, 64, 4, '#4C5D5A')
    + r(142, 236, 76, 150, '#1F4F7A') + r(142, 236, 38, 150, '#2B6799') + r(178, 236, 4, 150, '#163A5A') + r(132, 226, 96, 12, '#B5703F') + c(172, 314, 4, brassL) + c(188, 314, 4, brassL)
    + r(306, 236, 50, 58, '#163A5A') + r(306, 236, 25, 58, '#2B6799') + r(298, 294, 66, 9, '#B5703F') + r(298, 222, 66, 10, '#B5703F')
    + r(122, 386, 118, 10, '#D9BE93') + p('M244 386h30l-5 -30h-20z', '#A14F2E') + p('M259 358c-24 -10 -20 -34 -6 -40c-2 16 4 20 6 26c4 -14 12 -20 24 -20c2 20 -10 30 -24 34z', '#55703C') + l('M112 372H98V330', '#8B5F38', 4);
}
function hotel() { // corner hotel, deco balconies, lit at dusk
  const lit = '#F2C46E';
  return r(0, 0, 480, 480, '#8793A6') + r(0, 250, 480, 150, '#C9A79A') + p('M0 270H64V240H120V400H0zM400 260H480V400H400z', '#6E7890') + r(0, 396, 480, 84, '#4A4F5E')
    + r(110, 96, 268, 304, '#EAD9B8') + r(290, 96, 88, 304, '#C2AC87') + p('M206 96V46H274V96z', '#EAD9B8') + p('M246 96V46H274V96z', '#C2AC87') + r(198, 38, 84, 10, '#7A4A36') + r(100, 88, 288, 12, '#7A4A36') + r(238, 12, 4, 28, ink)
    + [0, 1, 2, 3].map((j) => r(100, 156 + j * 58, 288, 8, '#7A4A36') + [0, 1, 2, 3, 4].map((i) => r(124 + i * 52, 114 + j * 58, 30, 42, (i + j * 2) % 3 === 0 ? '#39445C' : lit)).join('') + rep(24, (k) => r(104 + k * 12, 144 + j * 58, 3, 14, '#7A4A36')) + r(100, 141 + j * 58, 288, 4, '#7A4A36')).join('')
    + r(110, 338, 268, 62, '#7A4A36') + arch(214, 356, 54, 44, lit) + r(126, 350, 70, 40, lit) + r(286, 350, 74, 40, lit) + p('M192 340H290L302 356H180z', '#1F4F7A') + p('M208 400H274L300 440H182z', '#8E8A86')
    + r(60, 300, 5, 100, ink) + c(62, 296, 9, '#FBE7B4') + r(424, 300, 5, 100, ink) + c(426, 296, 9, '#FBE7B4');
}
function doGuna() { // the same brass weight, twice, the second larger
  const w = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">` + p('M-60 0L-46 -92H46L60 0z', brass) + p('M-60 0L-46 -92H-18L-26 0z', brassL) + p('M28 0L22 -92H46L60 0z', brassD) + r(-66, -4, 132, 16, brassD) + r(-14, -112, 28, 22, brassD) + `<circle cy="-128" r="20" fill="none" stroke="${brass}" stroke-width="11"/></g>`;
  return r(0, 0, 480, 480, '#3E5C55') + p('M0 0H480V120L0 300z', '#4F7169') + r(0, 356, 480, 124, wood) + r(0, 356, 480, 9, '#8A5E3E') + p('M60 392H210L300 440H120zM230 392H440L480 414V452H320z', woodD) + w(132, 384, 0.95) + w(326, 384, 1.7);
}

export const GROUP_SCENE: Readonly<Record<Group, () => string>> = { mitti, aasman, gulabi, santri, laal, peela, hara, gehra, rail, seva };
export const ACTION_SCENE: Readonly<Record<ActionName, () => string>> = { kabza, nahi, chori, adlaBadli, vasooli, shagun, chalo, makan, hotel, doGuna };
