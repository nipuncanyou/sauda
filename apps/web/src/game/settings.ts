import { create } from 'zustand';
import { setMuted } from '../sound/index.js';
import { randomId } from '../table/rng.js';

export interface Settings {
  motion: 'system' | 'full' | 'less';
  contrast: boolean;
  sound: boolean;
  /** Reading size, 1 to 2. */
  text: number;
  tier: 'auto' | 'flat';
}
const KEY = 'sauda.settings';
const base: Settings = { motion: 'system', contrast: false, sound: true, text: 1, tier: 'auto' };
const read = <T,>(key: string, fallback: T): T => {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') as T }; } catch { return fallback; }
};

export const useSettings = create<Settings & { set: (s: Partial<Settings>) => void }>((set, get) => ({
  ...read(KEY, base),
  set(s) {
    set(s);
    const { set: _set, ...all } = get();
    localStorage.setItem(KEY, JSON.stringify(all));
    apply();
  },
}));
function apply() {
  const s = useSettings.getState();
  setMuted(!s.sound);
  document.documentElement.style.fontSize = s.text === 1 ? '' : `${s.text * 100}%`;
  document.documentElement.classList.toggle('contrast', s.contrast);
}
apply();

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
export const lessMotion = (s: Settings = useSettings.getState()): boolean => s.motion === 'less' || (s.motion === 'system' && reduced.matches);

/** This device. With a room code it takes back a seat, so treat it as a password: never show, log or share it. */
export function deviceId(): string {
  let id = localStorage.getItem('sauda.device');
  if (!id) localStorage.setItem('sauda.device', (id = randomId(24)));
  return id;
}
export const savedName = () => localStorage.getItem('sauda.name') ?? '';
export const saveName = (n: string) => localStorage.setItem('sauda.name', n);

/** Whether this device has been offered the tutorial. */
export const hasLearned = () => localStorage.getItem('sauda.learned') !== null;
export const markLearned = () => localStorage.setItem('sauda.learned', '1');
