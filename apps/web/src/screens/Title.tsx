import { useEffect, useState } from 'react';
import { lessMotion } from '../game/settings.js';
import { Wordmark } from './Landing.js';

/** One star of the lattice on the card backs, and a smaller one inside it. */
const star = (r: number) => `M${Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8; const q = r * (i % 2 ? 0.7654 : 1); return `${(32 + q * Math.cos(a)).toFixed(1)} ${(32 + q * Math.sin(a)).toFixed(1)}`; }).join('L')}z`;
const LATTICE = star(32) + star(16);

const SEEN = 'sauda.title';

/** The title card, once per visit, and the short lattice wipe every other time a game starts. Any key or tap ends it. */
export function Title({ onDone }: { onDone: () => void }) {
  const [long] = useState(() => !sessionStorage.getItem(SEEN) && !lessMotion());
  useEffect(() => {
    if (lessMotion()) return onDone();
    sessionStorage.setItem(SEEN, '1');
    const t = setTimeout(onDone, long ? 2400 : 320);
    const stop = () => onDone();
    addEventListener('keydown', stop);
    return () => { clearTimeout(t); removeEventListener('keydown', stop); };
  }, [long, onDone]);
  return (
    <div className={`title ${long ? 'long' : 'short'}`} onPointerDown={onDone} role="presentation">
      <svg className="jaali" aria-hidden="true"><defs><pattern id="jaali" width="64" height="64" patternUnits="userSpaceOnUse"><path d={LATTICE} stroke="#C09A4A" strokeWidth="2" fill="none" /></pattern></defs><rect width="100%" height="100%" fill="#20274F" /><rect width="100%" height="100%" fill="url(#jaali)" /></svg>
      {long && <div className="title-mark"><Wordmark /><i /></div>}
    </div>
  );
}
