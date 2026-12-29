import type { Beat } from '../scene/types.js';

/** Files live in public/sound and come from art/sound/build.py. */
const FILES = ['land1', 'land2', 'land3', 'land4', 'slide1', 'slide2', 'slide3', 'slide4', 'lift', 'shuffle', 'fan', 'coin1', 'coin2', 'coin3', 'nahi', 'stamp', 'bell', 'win', 'ending-win', 'ending-lose'] as const;
type File = (typeof FILES)[number];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<File, AudioBuffer>();
let muted = false;
let turn = 0;

/** Call from the first tap or key press: browsers refuse sound before that. Safe to call again. */
export async function unlockSound(): Promise<void> {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
    await Promise.all(FILES.map(async (f) => {
      try {
        const r = await fetch(`/sound/${f}.mp3`);
        if (r.ok) buffers.set(f, await ctx!.decodeAudioData(await r.arrayBuffer()));
      } catch { /* A missing sound never stops the game. */ }
    }));
  }
  if (ctx.state === 'suspended') await ctx.resume();
}

export function setMuted(value: boolean): void {
  muted = value;
  if (ctx && master) master.gain.setTargetAtTime(value ? 0 : 1, ctx.currentTime, 0.01);
}

/** Left to right place of a seat, -0.7 to 0.7. Place 0 is you, then clockwise: left, top, right. */
export const panFor = (place: number, seats: number): number =>
  place === 0 || seats < 2 ? 0 : -0.7 * Math.cos((Math.PI * (place - 0.5)) / (seats - 1)) || 0;

function play(file: File, pan = 0, delay = 0, gain = 1): void {
  const buffer = buffers.get(file);
  if (!ctx || !master || !buffer || muted || ctx.state !== 'running') return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  // Real cards never land twice the same way.
  src.playbackRate.value = file === 'bell' || file.startsWith('ending') || file === 'win' ? 1 : 0.97 + ((turn * 5) % 7) * 0.01;
  const g = ctx.createGain();
  g.gain.value = gain;
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(g).connect(p).connect(master);
  src.start(ctx.currentTime + delay);
}

const cycle = (name: 'land' | 'slide', n = 4) => `${name}${(turn++ % n) + 1}` as File;

export const lift = (): void => play('lift');
export const land = (place: number, seats: number): void => {
  play(cycle('land'), panFor(place, seats));
  // Android only: the call does not exist on iOS.
  if (!muted) navigator.vibrate?.(8);
};

/** Sound for a beat as it starts. `landsAt` is when the first card touches down, in seconds. */
export function playBeat(beat: Beat, seats: number, placeOf: (seat: number) => number, landsAt: number): void {
  const pan = (seat: number | null) => (seat === null ? 0 : panFor(placeOf(seat), seats));
  const each = (gap: number, fn: (at: number, i: number) => void) => beat.cards.slice(0, 12).forEach((_, i) => fn(i * gap, i));
  switch (beat.kind) {
    case 'deal': return each(0.09, (at) => play(cycle('slide'), 0, at));
    case 'draw': return each(0.09, (at) => play(cycle('slide'), pan(beat.to), at));
    case 'play': return play(cycle('land'), pan(beat.to ?? beat.from), landsAt);
    case 'pay': return each(0.07, (at, i) => play(`coin${(i % 3) + 1}` as File, pan(beat.to), landsAt + at));
    case 'steal':
    case 'swap':
      play(cycle('slide'), pan(beat.from));
      return play(cycle('land'), pan(beat.to), landsAt);
    case 'nahi': return play('nahi', pan(beat.from), landsAt);
    case 'setComplete': return play('stamp', pan(beat.to), landsAt);
    case 'shuffle': return play('shuffle');
    case 'turn': return beat.to !== null && placeOf(beat.to) === 0 ? play('bell', 0, 0, 0.6) : undefined;
    case 'win': return play('stamp', 0, 0, 0.9); // the ending has its own sound
  }
}

/** The crowd at the end of a game. Returns a way to hush it. */
export function ending(won: boolean): () => void {
  const buffer = buffers.get(won ? 'ending-win' : 'ending-lose');
  if (!ctx || !master || !buffer || muted || ctx.state !== 'running') return () => {};
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buffer;
  src.connect(g).connect(master);
  src.start();
  navigator.vibrate?.(won ? [60, 60, 60, 60, 220] : [400]);
  return () => { g.gain.setTargetAtTime(0, ctx!.currentTime, 0.08); src.stop(ctx!.currentTime + 0.5); };
}
