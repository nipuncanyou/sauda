/** Wordmark, drawn for this game. x-height 100, ascender 55 above it. Counters are straight knife cuts. */
export const WORDMARK_W = 560;
export const WORDMARK_PATHS = [
  // s
  'M48 -2C60 -2 68 1 74 5L80 0H90V32H36L64 39C87 44 96 53 96 70C96 91 77 102 50 102C38 102 28 99 20 95L14 100H4V66H60L30 59C10 54 2 45 2 30C2 10 20 -2 48 -2z',
  // a
  'M118 32C122 9 140 -2 166 -2C198 -2 212 12 212 40V80L222 85V100H186L181 90C173 98 162 102 149 102C127 102 115 90 115 71C115 53 129 44 152 42L176 40V26L146 35zM142 74L176 56V80z',
  // u
  'M230 0H276V64L304 79V16L294 12V0H342V80L352 85V100H315L310 89C301 98 291 102 278 102C256 102 240 90 240 66V16L230 12z',
  // d
  'M424 -38L414 -43V-55H462V80L472 85V100H435L430 90C422 98 412 102 402 102C378 102 362 82 362 50C362 18 378 -2 404 -2C412 -2 419 0 424 4zM398 52L424 22V78z',
  // a
  'M484 32C488 9 506 -2 532 -2C564 -2 578 12 578 40V80L588 85V100H552L547 90C539 98 528 102 515 102C493 102 481 90 481 71C481 53 495 44 518 42L542 40V26L512 35zM508 74L542 56V80z',
];
export const wordmark = (x: number, y: number, h: number, fill: string, opacity = 1) =>
  `<g transform="translate(${x} ${y}) scale(${h / 157}) translate(-2 55)" fill="${fill}" fill-rule="evenodd"${opacity < 1 ? ` opacity="${opacity}"` : ''}>${WORDMARK_PATHS.map((d) => `<path d="${d}"/>`).join('')}</g>`;
/** The seal: an eight-point block-print star with four knife cuts. Not a letter, same whichever way up. */
export const seal = (cx: number, cy: number, s: number, fill: string) =>
  `<path transform="translate(${cx} ${cy}) scale(${s / 100})" fill="${fill}" fill-rule="evenodd" d="M0 -58L17 -41H41V-17L58 0L41 17V41H17L0 58L-17 41H-41V17L-58 0L-41 -17V-41H-17zM0 -40L7 -9L0 -4L-7 -9zM40 0L9 7L4 0L9 -7zM0 40L-7 9L0 4L7 9zM-40 0L-9 -7L-4 0L-9 7z"/>`;
