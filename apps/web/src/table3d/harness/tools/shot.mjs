// node shot.mjs <plan.json|inline js file> : one browser, closed at the end. Exports open(), sheet().
import { pathToFileURL } from 'node:url';
const pw = await import(process.env.PLAYWRIGHT ? pathToFileURL(`${process.env.PLAYWRIGHT}/index.mjs`).href : 'playwright');
export const OUT = process.env.OUT ?? '/private/tmp/claude-501/s/042185219887/scratchpad/table3d-shots';
import { mkdirSync } from 'node:fs'; mkdirSync(OUT, { recursive: true });
export const browser = await pw.chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
// Never leave a browser behind on a busy machine.
setTimeout(async () => { console.log('timed out'); await browser.close().catch(() => {}); process.exit(2); }, Number(process.env.LIMIT ?? 105) * 1000).unref();
export async function open(q = '', w = 1440, h = 900, dpr = 2) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${m.type()}]`, m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('[page]', e.message));
  await p.goto(`http://localhost:4731/?${q}`); await p.waitForFunction(() => window.H?.ready || window.H?.giveUps.length, null, { timeout: 60000 }); await p.waitForFunction(() => !window.H.live.stage || !window.H.live.stage.atlas.pending, null, { timeout: 60000 }); await p.waitForTimeout(300); return p;
}
export const shot = (p, name, o = {}) => p.screenshot({ path: `${OUT}/${name}.png`, ...o });
/** Stop the clock, step it by hand and lay the frames out in one picture, so a sheet shows exact moments. */
export async function sheet(p, name, move, times, { clip, cols = 3, tile = 640, pre, code } = {}) {
  await p.evaluate(() => { window.H.live.stage.manual = !0; }); if (pre) await p.evaluate(pre); if (code) await p.evaluate(`(async () => { ${code} })()`);
  if (move) await p.evaluate((m) => window.H.act(m), move);
  await p.waitForTimeout(150);
  const url = await p.evaluate(async ({ times, clip, cols, tile }) => {
    const s = window.H.live.stage, cv = s.renderer.domElement, k = cv.width / innerWidth, c = clip ?? [0, 0, innerWidth, innerHeight], th = Math.round((tile * c[3]) / c[2]);
    const out = document.createElement('canvas'); out.width = cols * tile; out.height = Math.ceil(times.length / cols) * (th + 18); const x = out.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, out.width, out.height); x.font = '13px sans-serif';
    let t = 0; for (const [i, at] of times.entries()) {
      for (let d = (at - t) / 1000; d > 1e-6; d -= 1 / 60) { s.advance(Math.min(d, 1 / 60)); await new Promise((r) => setTimeout(r)); } t = at; s.advance(0);
      const X = (i % cols) * tile, Y = Math.floor(i / cols) * (th + 18); x.drawImage(cv, c[0] * k, c[1] * k, c[2] * k, c[3] * k, X, Y + 18, tile, th); x.fillStyle = '#fff'; x.fillText(`${at} ms`, X + 4, Y + 13);
    } return out.toDataURL('image/jpeg', 0.9);
  }, { times, clip, cols, tile });
  const { writeFileSync } = await import('node:fs'); writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  await p.evaluate(() => { const s = window.H.live.stage; s.manual = false; s.wake(); });
}
