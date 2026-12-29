// node check.mjs : everything that can be proved by numbers. Needs the harness server on 4731.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { open, browser, OUT } from './shot.mjs';
process.on('uncaughtException', async (e) => { console.log('FAIL', String(e).slice(0, 600)); await browser.close(); process.exit(1); });
const only = process.argv[2], T = 'tier=high'; let bad = 0;
const say = (ok, name, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, more); };
const run = async (name, f) => { if (!only || only.split(',').includes(name)) await f(); };
const rest = (p) => p.waitForFunction(() => { const s = H.live.stage, a = window.__f; window.__f = s?.stats.frames; return s && a === s.stats.frames && !s.motion.active; }, null, { polling: 400, timeout: 40000 });
/** Largest distance, in CSS px, between where a card is drawn and where the page's own poseIn puts it. */
const off = (p) => p.evaluate(() => { const at = H.live.stage.motion.drawnAt(); let m = 0, n = 0, set = true; for (const [k, q, z] of H.places()) { if (z === 'draw' || !q) continue; const d = at.get(k); if (!d) { m = 99; continue; } n++; set &&= d.settled; m = Math.max(m, Math.abs(d.x - q.x), Math.abs(d.y - q.y), Math.abs(d.width - q.width), Math.abs(d.turn - q.turn) * q.width); } return { max: +m.toFixed(5), cards: n, extra: at.size - n, set }; });
const step = (p, s) => p.evaluate(async (s) => { const st = H.live.stage; for (let t = 0; t < s; t += 1 / 60) { st.advance(1 / 60); if (Math.round(t * 60) % 6 === 0) await new Promise((r) => setTimeout(r)); } }, s);

await run('align', async () => {
  for (const [w, h, d] of [[390, 844, 3], [1440, 900, 2]]) for (const n of [2, 5]) {
    const p = await open(`players=${n}&${T}`, w, h, d); const o = await off(p); say(o.max < 0.01 && !o.extra, `geometry ${w}px ${n} players`, JSON.stringify(o));
    // The picture itself: the canvas against the page's own cards laid on top in the same places.
    const png = await p.evaluate(() => { const s = H.live.stage; s.manual = true; s.advance(0); return s.renderer.domElement.toDataURL('image/png'); });
    const boxes = await p.evaluate(() => { const l = H.places().filter(([, q, z]) => q && z !== 'draw'); return l.filter(([, , z, i, of]) => (z === 'set' || z === 'discard' || z === 'hand') && i === of - 1 && !0).map(([k, q, z]) => ({ k, z, ...q })).filter((b) => b.width > 30); });
    writeFileSync(`${OUT}/al-${w}-${n}-3d.png`, Buffer.from(png.split(',')[1], 'base64')); writeFileSync(`${OUT}/al-${w}-${n}.json`, JSON.stringify({ d, boxes })); await p.close();
    const q = await open(`players=${n}&${T}&dom`, w, h, d); await q.evaluate(() => { H.live.stage.manual = true; }); await q.screenshot({ path: `${OUT}/al-${w}-${n}-dom.png`, timeout: 90000 }); await q.close();
    try { console.log(execFileSync('python3', [new URL('./align.py', import.meta.url).pathname, `${OUT}/al-${w}-${n}`]).toString().trim()); say(true, `pixels ${w}px ${n} players`); } catch (e) { say(false, `pixels ${w}px ${n} players`, e.stdout?.toString()); }
  }
});
await run('rest', async () => {
  const p = await open(`players=5&${T}`, 390, 844, 2); await rest(p); const a = await p.evaluate(() => H.live.stage.stats.frames); await p.waitForTimeout(3000); const b = await p.evaluate(() => H.live.stage.stats.frames);
  say(a === b, 'no frames drawn in 3 s of rest', `${a} then ${b}`);
  await p.evaluate(() => H.act('play')); await p.waitForTimeout(1500); await rest(p); const c = await p.evaluate(() => H.live.stage.stats.frames); await p.waitForTimeout(2000); say(c === await p.evaluate(() => H.live.stage.stats.frames) && c > b, 'and again after a beat', `${c - b} frames for the beat and the leaves dying down`); await p.close();
});
await run('beats', async () => {
  for (const [w, h, n] of [[390, 844, 2], [1440, 900, 5]]) { const p = await open(`players=${n}&${T}`, w, h, 1); await p.evaluate(() => { H.live.stage.manual = true; });
    for (const m of ['deal', 'draw', 'play', 'rivalPlay', 'pay', 'steal', 'swap', 'nahi', 'setComplete', 'shuffle', 'turn', 'win']) {
      await p.evaluate(() => { H.reset(); H.done.length = 0; }); await p.waitForTimeout(80); const id = await p.evaluate((m) => H.act(m), m); await p.waitForTimeout(80); await step(p, 5.5);
      const o = await off(p), d = await p.evaluate(() => [...H.done]); say(o.max < 0.01 && o.set && !o.extra && d.length === 1 && d[0] === id, `${m} ${w}px ends on the slots, told once`, JSON.stringify({ ...o, d }));
    }
    // Cut across each other at awkward moments, then left alone.
    await p.evaluate(() => { H.reset(); H.done.length = 0; }); await p.waitForTimeout(80);
    let worst = 0; for (const [m, t] of [['draw', 0.11], ['play', 0.07], ['rivalPlay', 0.19], ['pay', 0.21], ['steal', 0.33], ['swap', 0.05], ['nahi', 0.09], ['setComplete', 0.27], ['win', 0.6]]) { await p.evaluate((m) => H.act(m), m); await p.waitForTimeout(60);
      const jump = await p.evaluate((t) => { const s = H.live.stage, at = () => new Map([...s.motion.drawnAt()].map(([k, v]) => [k, [v.x, v.y]])); let was = at(), big = 0; for (let i = 0; i < t * 60; i++) { s.advance(1 / 60); const now = at(); for (const [k, [x, y]] of now) { const o = was.get(k); if (o) big = Math.max(big, Math.hypot(x - o[0], y - o[1])); } was = now; } return big; }, t); worst = Math.max(worst, jump); }
    await step(p, 6); const o = await off(p); say(o.max < 0.01 && o.set && !o.extra, `nine beats interrupted, ${w}px`, `${JSON.stringify(o)} largest step in one frame ${worst.toFixed(0)} px`);
    await p.close(); }
});
await run('drag', async () => {
  const p = await open(`players=2&${T}`, 390, 844, 2); await p.evaluate(() => { H.live.stage.manual = true; });
  const r = await p.evaluate(async () => { const k = H.hand()[3], w = () => new Promise((r) => setTimeout(r, 4)); let e = 0, tilt = 0; for (let i = 0; i < 40; i++) { const x = 120 + i * 5, y = 700 - i * 9; H.drag(k, x, y); while (H.live.stage.motion.drag?.x !== x) await w(); H.live.stage.advance(1 / 60); const m = H.live.stage.motion, a = m.actors.get(k), z = m.top(a), o = m.o, s = o.D / (o.D - z); e = Math.max(e, Math.abs(a.x.x * s + o.width / 2 - x), Math.abs(o.height / 2 - (-o.S + (a.y.x + o.S) * s) - y)); tilt = Math.max(tilt, Math.abs(a.tx.x), Math.abs(a.ty.x)); } H.drag(null); await w(); return { e, tilt: tilt * 57.3 }; });
  await step(p, 2); const o = await off(p); say(r.e < 0.01 && r.tilt < 8.6 && o.max < 0.01 && o.set, 'drag follows the finger and springs home', `error ${r.e.toFixed(4)} px, most tilt ${r.tilt.toFixed(1)} deg, home ${JSON.stringify(o)}`); await p.close();
});
await run('reduced', async () => {
  const p = await open(`players=2&${T}`, 390, 844, 1); await p.evaluate(() => { H.live.stage.manual = true; H.reduced(true); }); await p.waitForTimeout(80); await p.evaluate(() => H.act('steal')); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const s = H.live.stage, m = s.motion, spots = new Set(); let t = 0, a = -1; for (; t < 1; t += 1 / 120) { s.advance(1 / 120); for (const [k, v] of m.drawnAt()) spots.add(`${k}${v.x.toFixed(1)},${v.y.toFixed(1)}`); if (a < 0 && [...m.actors.values()].every((x) => x.settled)) a = t; } return { places: spots.size, cards: m.actors.size, fade: Math.round(a * 1000) }; });
  const o = await off(p); say(o.max < 0.01 && r.places <= r.cards + 8 && r.fade > 100 && r.fade <= 135, 'reduced motion: a fade, nothing travels', JSON.stringify({ ...r, ...o })); await p.close();
});
await run('context', async () => {
  const p = await open(`players=2&${T}`, 390, 844, 1); const lose = () => p.evaluate(() => H.live.stage.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  const first = await p.evaluate(() => { window.__s = H.live.stage; return 1; }); await lose(); await p.waitForFunction(() => H.live.stage && H.live.stage !== window.__s && H.live.stage.ready, null, { timeout: 30000 }); await p.waitForTimeout(800);
  say(first && (await off(p)).max < 0.01 && !(await p.evaluate(() => H.giveUps.length)), 'context lost once: built again, cards in place'); await lose(); await p.waitForTimeout(800); say((await p.evaluate(() => H.giveUps.join())) === 'context lost twice', 'lost twice: hands over to the flat table'); await p.close();
});
await run('cost', async () => {
  for (const [name, q, w, h, d] of [['phone 2 players', 'players=2&tier=medium', 390, 844, 3], ['phone 5 players, 3 decks, hands of 12, open', 'players=5&decks=3&hand=12&open&bank=18&sets=6&tier=medium', 390, 844, 3], ['the same, high', 'players=5&decks=3&hand=12&open&bank=18&sets=6&tier=high', 390, 844, 3], ['laptop, the same', 'players=5&decks=3&hand=12&open&bank=18&sets=6&tier=high', 1440, 900, 2], ['closed banks', 'players=5&decks=3&hand=12&shut&bank=18&sets=6&tier=medium', 390, 844, 3]]) {
    const p = await open(q, w, h, d); await rest(p); await p.evaluate(() => { H.live.stage.stats.frameMs.length = 0; H.act('pay'); });
    await p.waitForTimeout(1200); const r = await p.evaluate(() => { const s = H.live.stage.stats, f = [...s.frameMs].sort((a, b) => a - b); return { cards: H.live.stage.motion.actors.size, calls: s.calls, triangles: s.triangles, MB: +(s.textureBytes / 1048576).toFixed(1), tile: s.tile, faces: s.faces, frames: f.length, median: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)] }; });
    // Real cost of one frame with nothing hidden by vsync: draw 60 and wait for the GPU.
    r.gpuMs = +(await p.evaluate(() => { const s = H.live.stage, gl = s.renderer.getContext(), px = new Uint8Array(4); s.manual = true; s.motion.wind.x = 1; const t = performance.now(); for (let i = 0; i < 60; i++) { s.motion.wind.v = 1; s.advance(1 / 60); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / 60; })).toFixed(2);
    say((w > 700 || r.MB < 65) && (await off(p)).max < 0.01, name, JSON.stringify(r)); await p.close(); }
});
console.log(bad ? `${bad} failed` : 'all passed'); await browser.close(); process.exit(bad ? 1 : 0);
