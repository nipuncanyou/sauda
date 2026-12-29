/** Ten group icons, 24 px grid. Line weight 2 carries the shape, 1 carries detail that may vanish at 16 px. */
import { writeFileSync } from 'node:fs';
import { ICONS } from './icons.ts';
for (const [name, body] of Object.entries(ICONS)) {
  writeFileSync(new URL(`./${name}.svg`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter" stroke-linecap="butt">${body}</svg>\n`);
}
