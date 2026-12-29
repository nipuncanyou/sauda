import { lazy, useSyncExternalStore, type ComponentType } from 'react';
import type { TableProps } from '../scene/types.js';
import type { CardId } from '@sauda/contracts';
import fraunces from '../../../../art/fonts/fraunces-latin.woff2?url';
import archivo from '../../../../art/fonts/archivo-latin.woff2?url';
import caslon from '../../../../art/round2/faces/fonts/libre-caslon-condensed-latin-700-normal.woff2?url';
import franklin from '../../../../art/round2/faces/fonts/libre-franklin-latin-700-normal.woff2?url';
import franklinText from '../../../../art/round2/faces/fonts/libre-franklin-latin-400-normal.woff2?url';
import { DEFS, draw } from './CardFace.js';
import { useSettings } from '../game/settings.js';

/** A picture inside a canvas cannot see the page's fonts, so they are handed over. */
const FONTS = [
  { family: 'Fraunces', url: fraunces, extra: 'font-weight:100 900' },
  { family: 'Archivo', url: archivo, extra: 'font-weight:100 900;font-stretch:62% 125%' },
  { family: "'Libre Caslon Condensed'", url: caslon, extra: 'font-weight:700' },
  { family: "'Libre Franklin'", url: franklin, extra: 'font-weight:700' },
  { family: "'Libre Franklin'", url: franklinText, extra: 'font-weight:400' },
];

export type Tier = 'high' | 'medium' | 'low';

/** The 3D table lives in its own folder and loads only when it will be used. Until it exists the flat one is the game. */
const found = Object.values(import.meta.glob<typeof import('../table3d/index.js')>('../table3d/index.{ts,tsx}'))[0];
export const Table3D = found ? lazy(() => found().then((m) => {
  // The same drawings as the flat table, whichever set CardFace is using.
  let made: Promise<ReturnType<typeof m.svgFaces>> | null = null;
  const make = async () => m.svgFaces({
    defs: DEFS, fontCss: await m.fontCss(FONTS),
    face: (c, look) => draw({ card: c.id as CardId, size: look.size, as: look.as, held: look.held, rent: look.rent }),
    back: (look) => draw({ card: null, size: look.size }),
  });
  m.configureTable3D({ faces: async (...a) => (await (made ??= make()))(...a) });
  return { default: m.Table3D as ComponentType<TableProps> };
}).catch(() => {
  // It could not be fetched: the line dropped, or the game was updated since this page opened.
  drop();
  return { default: (() => null) as ComponentType<TableProps> };
})) : null;

const TRY = 'sauda.3d';
let lost = 0;
let tier: Tier = pick();
const listeners = new Set<() => void>();
const drop = () => { tier = 'low'; listeners.forEach((f) => f()); };

function pick(): Tier {
  if (!Table3D) return 'low';
  // The last 3D start never finished: do not try the same thing again.
  if (localStorage.getItem(TRY) === 'starting') return 'low';
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'low';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  if (memory < 4 || navigator.hardwareConcurrency < 4) return 'low';
  return memory >= 8 && window.innerWidth >= 1000 ? 'high' : 'medium';
}
if (tier !== 'low') {
  localStorage.setItem(TRY, 'starting');
  setTimeout(() => localStorage.removeItem(TRY), 8000);
  addEventListener('pagehide', () => localStorage.removeItem(TRY));
  // This event does not bubble, but it can be caught on the way down.
  document.addEventListener('webglcontextlost', () => { if (++lost >= 2) drop(); }, true);
}

export function useTier(): Tier {
  const chosen = useSettings((s) => s.tier);
  const now = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => tier);
  return chosen === 'flat' ? 'low' : now;
}
