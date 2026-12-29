/**
 * Plays whole games in a real browser. One browser at a time.
 *   node e2e/play.mjs --size 390x844 --by click|drag|keys --mode classic --bots 4 --seed abc [--less] [--text 2] [--shots dir] [--url http://127.0.0.1:4895]
 */
import { chromium } from 'playwright';
import { parseArgs } from 'node:util';
import { noGl, person } from './player.mjs';

const { values: a } = parseArgs({ options: {
  size: { type: 'string', default: '390x844' }, by: { type: 'string', default: 'click' }, mode: { type: 'string', default: 'classic' }, bots: { type: 'string', default: '4' },
  seed: { type: 'string', default: 'one' }, pace: { type: 'string', default: '0.25' }, less: { type: 'boolean', default: false }, text: { type: 'string', default: '1' },
  shots: { type: 'string' }, url: { type: 'string', default: 'http://127.0.0.1:4895' }, minutes: { type: 'string', default: '9' }, limit: { type: 'string', default: '0' }, gl: { type: 'boolean', default: false },
} });
const [width, height] = a.size.split('x').map(Number);
const tag = `${a.size}-${a.by}-${a.mode}${a.gl ? '-gl' : ''}${a.less ? '-less' : ''}${a.text !== '1' ? `-t${a.text}` : ''}`;
const phone = width < 600;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, reducedMotion: a.less ? 'reduce' : 'no-preference' });

const { errors, found, look, press, S, wait, step } = person(page, a, tag);

// Headless Chromium draws 3D in software, so the flat table is what gets played unless --gl is given.
if (!a.gl) await page.addInitScript(noGl);
await page.goto(`${a.url}/?seed=${a.seed}&pace=${a.pace}`);
await wait(500);
await look('first-visit'); await press(page.getByRole('button', { name: 'Skip tutorial' })); await wait(300);
await look('landing');
if (a.text !== '1') {
  await page.getByRole('button', { name: 'Settings' }).click(); await page.getByRole('button', { name: a.text === '2' ? 'Double' : 'Large', exact: true }).click(); await wait(250); await look('settings'); await page.keyboard.press('Escape'); await wait(200); await look('landing-big');
}
await page.locator('#name').fill('Nipun');
await press(page.getByRole('button', { name: 'Play against the computer' }));
await page.waitForSelector('.lobby');
const bots = page.locator('.chair button');
while (await bots.count() < Number(a.bots)) { await press(page.getByRole('button', { name: 'Add a computer player' })); await wait(80); }
while (await bots.count() > Number(a.bots)) { await press(bots.last()); await wait(80); }
await look('lobby');
const label = { classic: 'Classic', jaldi: 'Quick', khula: 'Open cards', band: 'Open money', bada: 'Big', toofan: 'Fast', shanti: 'Friendly' }[a.mode];
await press(page.locator('.modes button', { hasText: label }));
await press(page.getByRole('button', { name: 'Change the rules' }));
await wait(100); await look('lobby-rules');
await press(page.getByRole('button', { name: 'Start the game', exact: true }));
await wait(1100); if (!a.less) await page.screenshot({ path: `${a.shots ?? '.'}/${tag}-title.png` }).catch(() => {});
await wait(1500); await look('dealing');

const started = Date.now();
while (Date.now() - started < Number(a.minutes) * 60000) if (await step() === 'stop') break;
await wait(2600);
if (await page.locator('.ending').count()) { await look('ending'); await press(page.locator('.ending')); await wait(900); }
const last = await S();
if (last.ended) {
  await look('result');
  await page.locator('.result').evaluate((el) => el.scrollTo(0, 700)); await wait(1700); await look('result-lower'); await page.locator('.result').evaluate((el) => el.scrollTo(0, 1400)); await wait(150); await look('result-end');
  await press(page.locator('.result .answers button', { hasText: 'Leave' }));
  await press(page.getByRole('button', { name: 'Past games' })); await wait(400);
  if (await page.locator('.tabs [aria-pressed=true]').textContent() !== 'Against the computer') found.set('tab', 'stats: practice tab not chosen');
  await look('stats');
  if (!(await page.locator('.games li').count())) found.set('nogame', 'stats: finished game was not kept');
}
await browser.close();
console.log(`${tag} seed ${a.seed}: ${last.ended ? `won by seat ${last.winner} on ${last.by}, turn ${last.turn}` : `NOT FINISHED, turn ${last.turn} ${last.phase}`} in ${Math.round((Date.now() - started) / 1000)} s`);
for (const f of found.values()) console.log('  fault', f);
for (const e of new Set(errors)) console.log('  error', e);
process.exitCode = last.ended && !found.size && !errors.length ? 0 : 1;

