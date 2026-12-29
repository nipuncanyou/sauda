import type { Group } from '../../packages/contracts/src/cards.ts';

const thin = (d: string) => `<path stroke-width="1" d="${d}"/>`;
const solid = (d: string) => `<path fill="currentColor" stroke="none" d="${d}"/>`;

/** Inner markup only. Parent supplies fill none, stroke currentColor, stroke-width 2. */
export const ICONS: Readonly<Record<Group, string>> = {
  // clay water pot
  mitti: `<path d="M7 3.500H17M9 3.500V6.500C5.200 7.800 2.500 10.600 2.500 14C2.500 18.500 6.500 21.500 12 21.500C17.500 21.500 21.500 18.500 21.500 14C21.500 10.600 18.800 7.800 15 6.500V3.500"/>` + thin('M3 12H21M3 15.500L6 12L9 15.500L12 12L15 15.500L18 12L21 15.500'),
  // river boat, flat canopy on posts, long oar
  aasman: `<path d="M1.500 10.500C3 17 7 19 12 19C17 19 21 17 22.500 10.500C17.500 14.500 6.500 14.500 1.500 10.500zM6 4H18M8 4V13M16 4V13"/>` + thin('M12 5V13.500M2 22H8M10 22H14M16 22H22'),
  // paper kite
  gulabi: `<path d="M13 2L21 9.500L11 17L5 7z"/><path d="M11 17C11 20 7 18.500 6 22"/>` + thin('M13 2L11 17M5 7Q13 5 21 9.500'),
  // market stall
  santri: `<path d="M4 3H20L22 10H2zM4 10V21M20 10V21M4 16H20"/>` + thin('M9.500 3L8.700 10M14.500 3L15.300 10') + solid('M7 15a2 2 0 0 1 4 0zM13 15a2 2 0 0 1 4 0z'),
  // fort gate
  laal: `<path d="M3 21V4H7V8H10V4H14V8H17V4H21V21H15V16C15 14 13.500 13 12 12C10.500 13 9 14 9 16V21z"/>` + thin('M4 11H9M15 11H20'),
  // marigold
  peela: `<path d="M12 2.500C14 2.500 14.500 4.500 15 5C15.700 5 18 4.500 19 6C20 7.600 18.700 9 19 9.500C19.500 10 21.500 10.500 21.500 12.500C21.500 14.500 19.300 14.700 19 15.500C18.800 16.300 19.500 18.300 18 19.300C16.500 20.200 15 18.800 14.300 19C13.700 19.300 13.500 21.500 12 21.500C10.500 21.500 10.300 19.300 9.700 19C9 18.800 7.500 20.200 6 19.300C4.500 18.300 5.200 16.300 5 15.500C4.700 14.700 2.500 14.500 2.500 12.500C2.500 10.500 4.500 10 5 9.500C5.300 9 4 7.600 5 6C6 4.500 8.300 5 9 5C9.500 4.500 10 2.500 12 2.500z"/>` + solid('M12 9a3 3 0 1 0 .01 0z'),
  // towers over a tree line
  hara: `<path d="M5 13V7H11M11 14V2H19V13"/><path d="M1 21C1 17.500 4 16 6 17.500C7.500 14.500 11.500 14.500 13 17C15 15 18 15.500 18.500 18C21 17 23 19 23 21z"/>` + thin('M14 5V13M16.500 5V13M7.500 10V13'),
  // sea link
  gehra: `<path d="M12 2V22M1 16H23M12 3L2.500 16M12 3L21.500 16"/>` + thin('M12 7L6.500 16M12 7L17.500 16M2 20.500H8M16 20.500H22'),
  // train, head on
  rail: `<path d="M5 17V7C5 4 7 2.500 12 2.500C17 2.500 19 4 19 7V17zM5 11.500H19M8 17L4 22.500M16 17L20 22.500"/>` + thin('M12 5V11') + solid('M7 13.500h3v2H7zM14 13.500h3v2h-3z'),
  // current and water: a bolt inside a drop
  seva: `<path d="M12 1.500C15 6 19.500 10 19.500 14.500C19.500 19 16 22 12 22C8 22 4.500 19 4.500 14.500C4.500 10 9 6 12 1.500z"/>` + solid('M13.500 8L8 15.500H11.500L10.500 20L16 13H12.500z'),
};
