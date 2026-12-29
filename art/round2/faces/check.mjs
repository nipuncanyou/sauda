/**
 * npx tsx art/round2/faces/check.mjs [sheets]   (from the repo root)
 * Draws all 106 cards at 48, 90, 140, 200 and 320 px, with pictures, without them, and with wilds and sets in play. Fails on text that is clipped, leaves its panel, or touches other text, and on type under 11 px at 90 px and up (9 px at 200, where the client draws the full card and scales it up).
 * With "sheets" it also writes art/round2/proof/clear-*.png.
 */
import { mkdirSync, writeFileSync } from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { DECK, GROUPS, GROUP_INFO } from '../../../packages/contracts/src/cards.ts';
import { FONT_CSS, GROUP_COLOUR, INK, ON_COLOUR, PAPER, PICTURES, renderBack, renderFace } from './index.ts';
import { browser } from '../shot.mjs';
const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const over = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
let weak = 0; for (const g of GROUPS) { const a = ratio(GROUP_COLOUR[g], ON_COLOUR[g]), b = ratio(INK, over(GROUP_COLOUR[g], PAPER, .2)); console.log(`${GROUP_INFO[g].label}: name ${a.toFixed(1)}:1, marked row ${b.toFixed(1)}:1`); if (Math.min(a, b) < 4.5) weak++; }
const here = (p) => fileURLToPath(new URL(p, import.meta.url)), pics = (k) => (PICTURES.has(k) ? `../faces/pics/${k}.jpg` : undefined), sheets = process.argv.includes('sheets');
mkdirSync(here('../.tmp'), { recursive: true }); let bad = 0, drawn = 0;
for (const size of [48, 90, 140, 200, 320]) for (const mode of ['pictures', 'bare', 'in-play']) {
  const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const cards = mode === 'in-play' ? [...DECK.filter((c) => c.kind === 'wild').flatMap((c) => (c.any ? GROUPS : c.groups).flatMap((as) => range(GROUP_INFO[as].size).map((held) => [c, { as, held, picture: pics }]))), ...DECK.filter((c) => c.kind === 'property').flatMap((c) => range(GROUP_INFO[c.group].size).map((held) => [c, { held }]))] : DECK.map((c) => [c, mode === 'pictures' ? { picture: pics } : {}]);
  const file = here(`../.tmp/check-${size}-${mode}.html`), cols = size === 320 ? 9 : Math.floor(2000 / (size + 8));
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${FONT_CSS('../faces/fonts/')}body{margin:8px;background:#3A2519;display:grid;gap:8px;grid-template-columns:repeat(${cols},${size}px)}</style>${cards.map(([c, o]) => `<div data-id="${c.id}${o.as ? '/' + o.as : ''}" data-city="${c.kind === 'property' ? c.city : ''}">${renderFace(c, size, o)}</div>`).join('')}<div data-id="back">${renderBack(size)}</div>`);
  const p = await browser.newPage({ viewport: { width: size === 320 ? 2970 : 2020, height: 900 } }); const missing = []; p.on('requestfailed', (r) => missing.push(r.url())); await p.goto(pathToFileURL(file).href); await p.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  const out = await p.evaluate((size) => { const g = document.createElement('canvas').getContext('2d'), k = size / 630, errs = [], EPS = .35;
    for (const el of document.querySelectorAll('[data-id]')) { const s = el.querySelector('svg').getBoundingClientRect(); const box = (m, x0, y0, x1, y1) => { const q = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m)); return { l: Math.min(...q.map((e) => e.x)) - s.left, r: Math.max(...q.map((e) => e.x)) - s.left, t: Math.min(...q.map((e) => e.y)) - s.top, b: Math.max(...q.map((e) => e.y)) - s.top }; };
      const T = [...el.querySelectorAll('text')].map((t) => { const z = +t.getAttribute('font-size'); g.font = `${t.getAttribute('font-weight')} 100px ${t.getAttribute('font-family')}`; const m = g.measureText(t.textContent), b = t.getBBox(), n = z / 100; return { s: t.textContent, px: z * k, ...box(t.getScreenCTM(), b.x, +t.getAttribute('y') - m.actualBoundingBoxAscent * n, b.x + b.width, +t.getAttribute('y') + m.actualBoundingBoxDescent * n) }; });
      const B = [...el.querySelectorAll('rect.b')].map((r) => { const y = +r.getAttribute('y'); return box(r.getScreenCTM(), 0, y, 630, y + +r.getAttribute('height')); });
      const say = (m) => errs.push(`${el.dataset.id}: ${m}`);
      T.forEach((a, i) => { if (a.l < 3 * k || a.t < 3 * k || a.r > size - 3 * k || a.b > s.height - 3 * k) say(`"${a.s}" is clipped by the card`);
        for (const b of B) { const cy = (a.t + a.b) / 2; if (cy > b.t && cy < b.b && (a.t < b.t - EPS || a.b > b.b + EPS)) say(`"${a.s}" leaves its band`); }
        for (const c of T.slice(i + 1)) if (a.l < c.r - EPS && c.l < a.r - EPS && a.t < c.b - EPS && c.t < a.b - EPS) say(`"${a.s}" touches "${c.s}"`); });
      for (const w of T) if (w.px < (size === 48 ? 10.9 : size === 200 ? 9 : 10.99)) say(`"${w.s}" is ${w.px.toFixed(1)} px`);
    } return errs; }, size);
  drawn += cards.length + 1; const all = [...new Set(out), ...missing.map((m) => `missing ${m}`)]; bad += all.length; console.log(`${size} px, ${mode}: ${cards.length} faces, ${all.length ? all.length + ' problems' : 'clean'}`); all.slice(0, 40).forEach((e) => console.log('  ' + e));
  if (sheets && mode === 'pictures' && size !== 200) { if (size === 320) { const h = Math.ceil(320 * 880 / 630) + 8; for (let i = 0; i < 4; i++) await p.screenshot({ path: here(`../proof/clear-320-${i + 1}.png`), fullPage: true, clip: { x: 0, y: 4 + i * 3 * h, width: 2970, height: 3 * h + 4 }, timeout: 180000 }); } else await p.screenshot({ path: here(`../proof/clear-${size}.png`), fullPage: true, timeout: 180000 }); }
  if (sheets && mode === 'in-play' && (size === 90 || size === 48)) await p.screenshot({ path: here(`../proof/clear-${size}-in-play.png`), fullPage: true, timeout: 180000 });
  await p.close();
}
await browser.close(); bad += weak; console.log(bad ? `FAIL: ${bad}` : `OK: ${drawn} drawings`); process.exit(bad ? 1 : 0);
