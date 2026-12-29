// node client.mjs <mode as the lobby writes it> <WxH> <bots> <turns> : plays the real built game (preview on CLIENT, default 127.0.0.1:4732) with the 3D table on, on the real graphics chip.
import { mkdirSync } from 'node:fs';
import { browser, OUT } from './shot.mjs';
import { person } from '../../../../e2e/player.mjs';
const [mode = 'Classic', size = '390x844', bots = '4', limit = '6'] = process.argv.slice(2), [w, h] = size.split('x').map(Number), url = process.env.CLIENT ?? 'http://127.0.0.1:4732', phone = w < 600, dir = `${OUT}/client`; mkdirSync(dir, { recursive: true });
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; font-src 'self' data:; media-src 'self' blob:";
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 3 : 2, hasTouch: phone });
await page.route(`${url}/?*`, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, headers: { ...a.headers(), 'content-security-policy': CSP } }); });
await page.addInitScript(() => {
  const g = window.__g = { frames: 0, calls: 0, now: 0, gaps: [], work: [], tex: 0, last: 0, most: 0 }, P = WebGL2RenderingContext.prototype;
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = P[k]; P[k] = function (...a) { g.now++; g.calls++; return f.apply(this, a); }; }
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => { const c = g.now, s = performance.now(); f(t); if (g.now > c) { g.frames++; g.most = Math.max(g.most, g.now - c); g.work.push(performance.now() - s); if (g.last && t - g.last < 250) g.gaps.push(t - g.last); g.last = t; } });
});
page.setDefaultTimeout(90000); page.setDefaultNavigationTimeout(90000);
const a = { shots: dir, by: process.env.BY ?? 'keys', limit, few: false, noTour: true }, tag = `${mode}-${size}`, { errors, found, press, S, wait, step } = person(page, a, tag);
const end = async (e) => { if (e) console.log('FAIL', String(e).slice(0, 500)); await browser.close(); process.exit(e ? 1 : 0); }; process.on('uncaughtException', end); process.on('unhandledRejection', end);
await page.goto(`${url}/?seed=table&pace=1`); await page.locator('#name').fill('Asha'); await press(page.getByRole('button', { name: 'Practise alone' })); await page.waitForSelector('.lobby');
const n = async () => Number(await page.locator('.rivals output').textContent()); while (await n() < +bots) await press(page.getByRole('button', { name: 'More rivals' })); while (await n() > +bots) await press(page.getByRole('button', { name: 'Fewer rivals' }));
await press(page.locator('.modes button', { hasText: mode }).first()); await press(page.getByRole('button', { name: 'Deal', exact: true })); await wait(4000);
const has = await page.evaluate(() => ({ canvas: !!document.querySelector('canvas'), flat: document.querySelectorAll('.flat').length })); console.log(tag, JSON.stringify(has));
await page.screenshot({ path: `${dir}/${tag}-start.png`, timeout: 60000 });
const t0 = Date.now(); while (Date.now() - t0 < Number(process.env.SECS ?? 70) * 1000) if (await step() === 'stop') break;
for (let i = 0; i < 80 && !(await S()).mine; i++) await wait(100); await wait(2500);
const still = async () => page.evaluate(() => window.__g.frames), x = await still(); let quiet = 'busy'; if (!(await S()).busy) { await wait(1500); quiet = await still() - x; }
await page.screenshot({ path: `${dir}/${tag}-end.png`, timeout: 60000 });
const r = await page.evaluate(() => { const g = window.__g, q = (a, p) => { const s = [...a].sort((x, y) => x - y); return +(s[Math.floor(s.length * p)] ?? 0).toFixed(1); }; return { frames: g.frames, mostCallsInAFrame: g.most, gap50: q(g.gaps, .5), gap95: q(g.gaps, .95), js50: q(g.work, .5), js95: q(g.work, .95), canvas: !!document.querySelector('canvas') }; });
const s = await S(); console.log(tag, `turn ${s.turn}`, JSON.stringify({ ...r, framesWhileWaiting: quiet }));
for (const f of found.values()) console.log('  fault', f); for (const e of new Set(errors)) console.log('  error', e);
await end();
