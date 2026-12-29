/** Goes through the tutorial the way a newcomer would: does only what the box says. node e2e/lesson.mjs [--size 390x844] [--shots dir] [--url ...] */
import { chromium } from 'playwright';
import { parseArgs } from 'node:util';
import { faults } from './checks.mjs';
import { noGl } from './player.mjs';

const { values: a } = parseArgs({ options: { size: { type: 'string', default: '390x844' }, shots: { type: 'string' }, url: { type: 'string', default: 'http://127.0.0.1:4895' } } });
const [width, height] = a.size.split('x').map(Number);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 600 ? 2 : 1 });
await page.addInitScript(noGl);
const bad = new Set();
page.on('pageerror', (e) => bad.add(e.message));
page.on('console', (m) => { if (m.type() === 'error') bad.add(m.text().slice(0, 200)); });
await page.goto(`${a.url}/?seed=l`);
await page.getByRole('button', { name: 'Start the tutorial' }).click();
const said = [];
let done = false;
const started = Date.now();
while (Date.now() - started < 240000) {
  await page.waitForTimeout(250);
  if (await page.locator('.lesson-done').count()) { done = true; break; }
  const text = await page.locator('.coach p').textContent({ timeout: 2000 }).catch(() => null);
  if (!text) continue;
  if (said.at(-1) !== text) {
    said.push(text);
    await page.waitForTimeout(650);
    // The box must never cover the thing it points at, and there is always a way out.
    const hit = await page.evaluate(() => { const c = document.querySelector('.coach')?.getBoundingClientRect(); const p = document.querySelector('.point')?.getBoundingClientRect(); return c && p ? Math.min(Math.min(c.right, p.right) - Math.max(c.left, p.left), Math.min(c.bottom, p.bottom) - Math.max(c.top, p.top)) : -1; });
    if (hit > 1) bad.add(`the box covers what it points at by ${hit.toFixed(0)}: ${text}`);
    if (!(await page.getByRole('button', { name: 'Skip tutorial' }).count())) bad.add(`no way out at: ${text}`);
    for (const f of await page.evaluate(faults)) bad.add(`${f} at: ${text.slice(0, 40)}`);
    if (a.shots) await page.screenshot({ path: `${a.shots}/lesson-${width}-${String(said.length).padStart(2, '0')}.png` });
  }
  const next = page.locator('.coach .main');
  if (await next.count()) { await next.click(); continue; }
  const p = await page.locator('.point').boundingBox({ timeout: 300 }).catch(() => null);
  if (p) await page.mouse.click(p.x + p.width / 2, p.y + p.height / 2);
}
if (a.shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${a.shots}/lesson-${width}-end.png` }); }
await browser.close();
console.log(`tutorial ${a.size}: ${done ? 'won' : 'NOT FINISHED'} in ${Math.round((Date.now() - started) / 1000)} s, ${said.length} steps`);
if (!done) console.log(said.join('\n'));
for (const b of bad) console.log('  fault', b);
process.exitCode = done && !bad.size ? 0 : 1;
