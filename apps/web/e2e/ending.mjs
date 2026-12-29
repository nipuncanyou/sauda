/** Pictures of both endings, moment by moment. Needs the dev server: node e2e/ending.mjs --url http://127.0.0.1:4897 --shots DIR */
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
const { values: a } = parseArgs({ options: { url: { type: 'string' }, shots: { type: 'string' }, size: { type: 'string', default: '390x844' } } });
const [width, height] = a.size.split('x').map(Number);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(a.url);
for (const won of [true, false]) {
  await page.evaluate(async (won) => {
    const src = await (await fetch('/src/screens/Coach.tsx')).text();
    const React = await import(src.match(/"([^"]*\/react\.js[^"]*)"/)[1]);
    const dom = await import((await (await fetch('/src/main.tsx')).text()).match(/"([^"]*react-dom_client\.js[^"]*)"/)[1]);
    const { Ending } = await import('/src/screens/Ending.tsx');
    document.getElementById('ending-test')?.remove();
    const el = document.createElement('div'); el.id = 'ending-test'; document.body.append(el);
    const create = React.createElement ?? React.default.createElement;
    (dom.createRoot ?? dom.default.createRoot)(el).render(create(Ending, { won, name: 'Tara', onDone: () => {} }));
  }, won);
  await page.waitForSelector('.ending');
  // Stopped at a moment, not raced against the clock.
  for (const t of won ? [450, 900, 1800, 2700, 3600, 4700] : [1100, 1750, 2200, 3000, 4000, 5400]) {
    await page.evaluate((ms) => document.getAnimations().forEach((x) => { x.pause(); x.currentTime = ms; }), t);
    await page.screenshot({ path: `${a.shots}/${won ? 'win' : 'lose'}-${width}-${t}.png` });
  }
}
await browser.close();
console.log(errors.length ? errors : 'no page errors');
