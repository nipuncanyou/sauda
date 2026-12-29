import { useEffect, useMemo, useState } from 'react';
import type { Size } from '../scene/layout.js';

const measure = () => ({
  width: window.innerWidth, height: window.innerHeight,
  text: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16,
});

/** The window and the reader's type size. */
export function useSize(setting: number): Size {
  const [s, setS] = useState(measure);
  useEffect(() => {
    const on = () => setS(measure());
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [setting]);
  return useMemo(() => s, [s.width, s.height, s.text]); // eslint-disable-line react-hooks/exhaustive-deps
}
