/**
 * Friends on their own phones against the real server and the production build.
 *   node e2e/room.mjs [--mode classic] [--people 3] [--shots dir]
 * Starts its own server on a free port. Drops one line, reloads one page and opens one seat twice on the way.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { noGl, person } from './player.mjs';

const { values: a } = parseArgs({ options: { mode: { type: 'string', default: 'Quick' }, people: { type: 'string', default: '3' }, shots: { type: 'string' }, minutes: { type: 'string', default: '12' }, port: { type: 'string', default: '4896' }, /** A site that is already up, in place of a server of our own. */ url: { type: 'string' } } });
const url = a.url ?? `http://127.0.0.1:${a.port}`;
const server = a.url ? null : spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], { cwd: fileURLToPath(new URL('../../server', import.meta.url)), env: { ...process.env, PORT: a.port }, stdio: ['ignore', 'ignore', 'inherit'] });
const problems = [];
const all = [];
/** Playwright's own waiting builds code from text, which the page's policy rightly refuses. */
const until = async (page, fn, arg = null, ms = 15000) => { const t = Date.now(); while (!(await page.evaluate(fn, arg))) { if (Date.now() - t > ms) throw new Error(`waited too long for ${fn}`); await page.waitForTimeout(80); } };
const browser = await chromium.launch();
try {
  for (let i = 0; i < 90; i++) { if (await fetch(url).then((r) => r.ok).catch(() => false)) break; await new Promise((ok) => setTimeout(ok, 500)); }
  const sizes = [[1280, 800], [390, 844], [320, 640], [768, 1024], [360, 740]];
  const names = ['Nipun', 'Isha', 'Dev', 'Rohan', 'Zoya'];
  let link;
  for (let i = 0; i < Number(a.people); i++) {
    const [width, height] = sizes[i];
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: i === 2 ? 'reduce' : 'no-preference' });
    await context.addInitScript(noGl);
    const page = await context.newPage();
    const p = person(page, { by: ['click', 'drag', 'keys'][i % 3], shots: a.shots, limit: '0', dice: 11 + i, noTour: true, few: true, reader: true }, `room-${names[i]}`);
    await page.goto(i ? link : `${url}/?seed=x`);
    if (i) { await page.goto(`${link}?seed=x`); if (await page.locator('#code').inputValue() !== link.slice(-6)) problems.push('the link did not carry the code'); }
    if (await page.getByRole('button', { name: 'Skip tutorial' }).count()) await page.getByRole('button', { name: 'Skip tutorial' }).click();
    await page.locator('#name').fill(names[i]);
    await p.press(page.getByRole('button', { name: i ? 'Join the table' : 'Play with friends' }));
    await page.waitForSelector('.lobby');
    link ??= `${url}/r/${(await page.locator('.room-code').textContent()).trim()}`;
    all.push({ ...p, page, context, name: names[i] });
  }
  const [host, second, third] = all;
  await host.press(host.page.locator('.modes button', { hasText: a.mode }));
  await until(second.page, (m) => document.querySelector('.picked-mode b')?.textContent === m, a.mode);
  await host.press(host.page.getByRole('button', { name: 'Add a computer player' }));
  await until(second.page, (n) => document.querySelectorAll('.chair').length === n, all.length + 1);
  for (const p of all.slice(1)) { await p.look('lobby'); await p.press(p.page.getByRole('button', { name: 'I am ready' })); }
  await until(host.page, () => !document.querySelector('.lobby .main').disabled); await host.look('lobby');
  await host.press(host.page.getByRole('button', { name: 'Start the game', exact: true }));
  await host.wait(2600);

  const started = Date.now();
  let done = new Set(), upset = 0;
  const each = all.map(async (p) => { while (Date.now() - started < Number(a.minutes) * 60000 && !done.has('stop')) { if (p.hold) { await p.wait(100); continue; } p.busy = true; const r = await p.step(); p.busy = false; if (r === 'stop') { done.add(p.name); return; } } });
  const quiet = async (p) => { p.hold = true; while (p.busy) await p.wait(30); };
  const trouble = (async () => {
    await host.wait(15000);
    // The line goes for a while and comes back.
    await quiet(third); await third.context.setOffline(true); await host.wait(6000); await third.look('offline'); await third.context.setOffline(false);
    await until(third.page, () => window.sauda.getState().linkUp, null, 20000).then(() => upset++, () => problems.push('did not come back after the line dropped')); third.hold = false;
    await host.wait(5000);
    // A reload keeps the seat.
    await quiet(second); await second.page.goto(`${link}?seed=x`); await second.page.waitForSelector('.table, .result', { timeout: 15000 }).then(() => upset++, () => problems.push('reload lost the seat'));
    // The same seat in a second tab.
    if (await second.page.locator('.table').count()) {
      const twin = await second.context.newPage(); await twin.goto(`${link}?seed=x`); await twin.waitForSelector('.table, .result', { timeout: 15000 });
      await second.page.getByText('Open on another screen').first().waitFor({ timeout: 8000 }).then(() => upset++, () => problems.push('the first tab was not told'));
      await second.look('elsewhere');
      await second.page.getByRole('button', { name: 'Play here' }).click();
      await until(second.page, () => window.sauda.getState().linkUp && !window.sauda.getState().elsewhere, null, 8000).then(() => upset++, () => problems.push('could not take the seat back'));
      // The other tab is told in turn, and can let go for good.
      await twin.getByRole('button', { name: 'Leave it there' }).click({ timeout: 8000 }).catch(() => problems.push('the second tab was not told'));
      await twin.waitForTimeout(400);
      if (await twin.getByText('Open on another screen').count() || new URL(twin.url()).pathname !== '/') problems.push('"Leave it there" did not let go');
      await twin.close();
    }
    second.hold = false;
  })().catch((e) => { problems.push(`trouble: ${e.message.split('\n')[0]}`); second.hold = third.hold = false; });
  await Promise.all([...each, trouble]);
  const ends = [];
  for (const p of all) { await p.page.locator('.ending').click({ timeout: 4000 }).catch(() => {}); await p.wait(1500); const s = await p.S(); ends.push(`${s.winner}/${s.by}/${s.turn}`); if (!s.ended) problems.push(`${p.name} did not finish: ${JSON.stringify(s)}`); else await p.look('result'); if (s.ended && !(await p.page.locator('.standings li').count())) problems.push(`${p.name} has no numbers`); }
  if (new Set(ends).size !== 1) problems.push(`they disagree about the end: ${ends}`);
  // Leaving and looking back: the game is on this device, under friends.
  if (await second.page.locator('.result').count()) { await second.page.locator('.result .answers button', { hasText: 'Leave' }).click(); await second.page.getByRole('button', { name: 'Past games' }).click(); await second.wait(500); await second.look('stats');
  if (!(await second.page.locator('.pairs-board article').count())) problems.push('no head to head with friends'); }
  console.log(`room ${a.mode}, ${all.length} people: ${ends[0]}, ${upset} of 4 upsets survived, ${Math.round((Date.now() - started) / 1000)} s`);
} catch (e) { problems.push(e.message.split('\n')[0]); } finally { for (const p of all) { for (const f of p.found.values()) problems.push(`${p.name} fault ${f}`); for (const e of new Set(p.errors)) problems.push(`${p.name} ${e}`); }
  await browser.close(); server?.kill('SIGTERM'); }
for (const p of problems) console.log('  ', p);
process.exitCode = problems.length ? 1 : 0;
