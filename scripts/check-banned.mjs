// Fails when source uses randomness or a clock where the brief forbids it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const everywhere = [[/Math\.random\(/, 'Math.random is banned: use the seeded generator']];
const inRules = [
  [/Date\.now|new Date\b|performance\.now/, 'the rules package may not read a clock: use ctx.now'],
];
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!/\.(ts|tsx|js|mjs)$/.test(name)) continue;
    const rules = path.includes(join('packages', 'rules', 'src')) ? [...everywhere, ...inRules] : everywhere;
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
      for (const [re, why] of rules) if (re.test(line)) hits.push(`${path}:${i + 1} ${why}`);
    });
  }
}
for (const root of ['packages', 'apps']) walk(root);
if (hits.length) { console.error(hits.join('\n')); process.exit(1); }
