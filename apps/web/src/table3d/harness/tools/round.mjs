// node round.mjs '[{"name","q","size":"phone|phone3|desk|desk2","move","times":[ms],"clip","cols","tile","code"}]' : contact sheets as jpg in $OUT.
import { open, sheet, browser } from './shot.mjs';
const S = { phone: [390, 844, 1], phone3: [390, 844, 3], desk: [1440, 900, 1], desk2: [1440, 900, 2] }, W = { phone: 780, phone3: 1170, desk: 1800, desk2: 2880 };
const end = async (e) => { if (e) console.log(String(e).slice(0, 400)); await browser.close(); process.exit(e ? 1 : 0); }; process.on('uncaughtException', end);
for (const j of JSON.parse(process.argv[2])) {
  const s = j.size ?? 'desk', t = Date.now(), p = await open(j.q ?? '', ...S[s]);
  await sheet(p, j.name, j.move ?? null, j.times ?? [0], { clip: j.clip, code: j.code, cols: j.cols ?? (j.times ? 3 : 1), tile: j.tile ?? W[s] });
  console.log(j.name, Date.now() - t, 'ms', JSON.stringify(await p.evaluate(() => window.H.done))); await p.close();
}
await end();
