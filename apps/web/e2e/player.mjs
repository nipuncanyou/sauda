import { mkdirSync } from 'node:fs';
import { faults } from './checks.mjs';

/** For addInitScript: a device without WebGL, which gets the flat table. */
export const noGl = () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...r) { return /webgl/.test(k) ? null : get.call(this, k, ...r); }; };

/** One person at a table: looks at the page, moves by `a.by` (click, drag or keys), and notes what is wrong. */
export function person(page, a, tag) {
if (a.shots) mkdirSync(a.shots, { recursive: true });
const errors = [];
page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|AudioContext|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); });
const found = new Map();
const taken = {};
/** Look for faults now, and keep up to `n` pictures of each moment. */
async function look(what, n = 1) {
  if (a.few && taken[what] >= 4) return;
  let list = await page.evaluate(faults);
  if (list.length) { await wait(260); list = await page.evaluate(faults); } // what is still wrong once things have settled
  const fresh = list.filter((f) => !found.has(f.replace(/[\d.]+/g, '#')));
  for (const f of fresh) found.set(f.replace(/[\d.]+/g, '#'), `${what}: ${f}`);
  taken[what] = (taken[what] ?? 0) + 1;
  if (a.shots && (taken[what] <= n || (fresh.length && taken[what] < 40))) await page.screenshot({ path: `${a.shots}/${tag}-${what}-${taken[what]}.png` });
}
const S = () => page.evaluate(() => {
  const s = window.sauda.getState(); const v = s.view; if (!v) return { none: true };
  const busy = !!(s.queue.current || s.queue.waiting.length);
  const slip = document.querySelector('.slip')?.className.replace('slip ', '') ?? null;
  return { phase: v.phase, mine: v.turn.seat === v.you, turn: v.turn.number, plays: v.config.playsPerTurn - v.turn.playsUsed, busy, slip, ended: s.ended, sent: !!s.sent, hand: v.hand, notice: s.notice, seq: s.log.length, sheet: !!s.sheet, limit: v.config.handLimit, winner: v.winner, by: s.log.findLast((e) => e.type === 'won')?.by };
});
const wait = (ms) => page.waitForTimeout(ms);
let seed = a.dice ?? 7;
const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
async function press(loc) {
  if (a.by === 'keys') { await loc.focus(); await page.keyboard.press('Enter'); } else await loc.click({ timeout: 45000 });
}

/** Property first, then whatever comes, so games move on. */
function pick(ids) { return ids.find((id) => /^p-/.test(id)) ?? ids[rnd(Math.max(1, ids.length))]; }
async function tap(id) {
  if (a.by === 'keys') {
    // The way a person does it: into the hand, then along it.
    const index = (await S()).hand.indexOf(id);
    await page.locator('.hand button[tabindex="0"]').focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < index; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    return;
  }
  const b = await page.locator(`.hand [data-card="${id}"]`).boundingBox();
  await page.mouse.click(b.x + 9, b.y + b.height * 0.5);
}
async function answer() {
  for (let i = 0; i < 9; i++) {
    await wait(400);
    const s = await S();
    if (s.slip === 'question') { await look('question', 5); const o = page.locator('.slip .options button, .slip .card-button'); await press(o.nth(rnd(await o.count()))); }
    else if (s.slip === 'confirm') { await look('confirm', 4); await press(page.locator('.slip .main')); }
    else return;
  }
}
async function dragOut(id) {
  const b = await page.locator(`.hand [data-card="${id}"]`).boundingBox();
  const x = b.x + 10, y = b.y + b.height * 0.4;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 40, { steps: 4 });
  const zones = await page.evaluate(() => [...document.querySelectorAll('.drop.yes')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, c: el.className }; }));
  await look('dragging', 3);
  const z = zones.find((q) => /set-drop|at-sets/.test(q.c)) ?? zones.find((q) => /middle|seat/.test(q.c)) ?? zones[0];
  if (!z) { await page.mouse.up(); return false; }
  const to = [z.x + z.w * 0.5, z.y + z.h * 0.5];
  await page.mouse.move(...to, { steps: 8 });
  // The card must be exactly under the hand, not on its way there.
  const off = await page.evaluate(async ([key, px, py, gx, gy]) => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); const el = document.querySelector(`.flat[data-key="${key}"] .flat-card`); const r = el.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - (px - gx), r.y + r.height / 2 - (py - gy)); }, [id, ...to, x - (b.x + b.width / 2), y - (b.y + b.height / 2)]);
  if (off > 6) found.set('lag', `drag: card ${off.toFixed(1)} px from the hand ${JSON.stringify(await page.evaluate(() => { const s = window.sauda.getState(); return { drag: s.drag, sheet: s.sheet, lifted: s.lifted, mine: s.view.turn.seat === s.view.you, seq: s.log.length, left: Math.round((s.view.turn.deadline - s.table.now()) / 1000) }; }))}`);
  await look('over-zone', 3);
  await page.mouse.up();
  return true;
}
/** Every sheet that can be opened at the table. */
async function tour() {
  const menu = page.getByRole('button', { name: 'Menu' });
  await press(menu); await wait(250); await look('menu');
  await press(page.locator('.menu-lines button', { hasText: 'How to play' })); await wait(250); await look('help'); await press(page.locator('.tabs button', { hasText: 'All cards' })); await wait(250); await look('all-cards'); await press(page.locator('.tabs button', { hasText: 'Every rule' })); await wait(250); await look('rules'); await page.keyboard.press('Escape'); await wait(150);
  await press(menu); await wait(100); await press(page.locator('.menu-lines button', { hasText: 'What happened' })); await wait(200); await look('log'); await page.keyboard.press('Escape'); await wait(150);
  await press(page.locator('.seat').first()); await wait(250); await look('seat'); await page.keyboard.press('Escape'); await wait(150);
  { const b = await page.locator('.flat[data-zone^="set:0"], .flat[data-zone^="set:"]').last().boundingBox(); if (b) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await wait(250); await look('one-set'); await page.keyboard.press('Escape'); await wait(150); } }
  await press(page.locator('.bank')); await wait(250); await look('own-table'); await page.keyboard.press('Escape'); await wait(150);
}

let stuck = 0, lastSeq = -1, tried = new Set(), turn = 0, moves = 0, sheets = a.noTour ?? false;
/** One look and at most one move. Says 'stop' when there is nothing more to do. */
async function step() {
  const s = await S();
  if (s.ended) return 'stop';
  if (s.seq === lastSeq) { if (++stuck > 260) { found.set('stuck', `stuck: ${JSON.stringify(s)}`); await look('stuck'); return 'stop'; } } else { stuck = 0; lastSeq = s.seq; }
  if (s.busy || s.none || s.sent) { if (a.shots && rnd(5) === 0) await page.screenshot({ path: `${a.shots}/${tag}-moving.png` }).catch(() => {}); await wait(60); return; }
  if (Number(a.limit) && s.turn > Number(a.limit)) return 'stop';
  if (s.phase === 'over') { await wait(200); return; }
  if (s.turn !== turn) { turn = s.turn; tried = new Set(); }
  if (s.sheet) {
    if (['asked', 'pay', 'discard'].includes(s.slip)) found.set('hidden', `${s.slip}: hidden under an open sheet`);
    if (s.mine || s.slip) { await page.keyboard.press('Escape'); await wait(120); return; }
  } else if (a.reader && !s.mine && !s.slip && rnd(6) === 0) await page.evaluate(() => window.sauda.setState({ sheet: 'help' })); // someone reads the rules while others play
  await wait(s.slip ? 380 : 140); // a slip ignores the first moments; let the last card settle before judging the picture
  try {
    if (s.slip === 'asked') {
      await look('asked', 2);
      const n = page.locator('.slip .nahi');
      await press(await n.isEnabled() && rnd(3) ? n : page.locator('.slip .answers button').nth(1));
      return;
    }
    if (s.slip === 'pay') {
      await look('pay', 2);
      const near = page.locator('.slip .answers button').nth(1);
      if (moves++ % 2 || !(await near.count())) { for (const b of await page.locator('[data-pay]').all()) { if (await page.locator('.pay .main').isEnabled()) break; if (await b.getAttribute('aria-pressed') === 'false') await press(b); } }
      if (!(await page.locator('.pay .main').isEnabled())) await press(near);
      await wait(80); await look('pay-chosen', 2);
      await press(page.locator('.pay .main'));
      return;
    }
    if (s.slip === 'discard') {
      await look('discard', 2);
      const extra = s.hand.length - s.limit;
      for (const id of s.hand.slice(0, extra)) await tap(id);
      await wait(150); await look('discard-chosen');
      await press(page.locator('.discard .main'));
      return;
    }
    if (s.mine && s.phase === 'awaitDraw') { await look('draw'); if (moves % 3) await press(page.locator('.actions .take')).catch(() => {}); else await wait(300); moves++; return; }
    if (s.mine && s.phase === 'action') {
      await look('my-turn', 6);
      if (!sheets && s.turn > 12) { sheets = true; await tour(); return; }
      const card = s.plays > 0 && pick(s.hand.filter((id) => !tried.has(id)));
      if (!card) { await press(page.locator('.end')); await wait(100); return; }
      tried.add(card);
      if (a.by === 'drag' && await dragOut(card)) { await answer(); return; }
      await tap(card);
      await wait(420); await look('reading', 6);
      const go = page.locator(".slip.reading .use[aria-disabled='false']");
      const n = await go.count();
      if (!n) { if (a.by === 'keys') await page.keyboard.press('Escape'); else await page.locator('.slip .cancel').click(); await wait(80); return; }
      // Cards that do something before cards that sit in the bank.
      await press(go.first());
      await answer();
      return;
    }
    if (rnd(12) === 0) await look('watching', 3);
  } catch (e) { errors.push(`move failed: ${String(e.message).split('\n').filter((l) => /Error|Timeout|intercepts|locator\(/.test(l)).slice(0, 4).join(' / ')} at ${JSON.stringify(await S())}`); if (errors.length > 12) return 'stop'; }
  await wait(60);
}
return { errors, found, look, press, S, wait, step };
}
