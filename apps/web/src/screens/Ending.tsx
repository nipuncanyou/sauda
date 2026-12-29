import { useEffect, useRef, type CSSProperties } from 'react';
import { lessMotion, useSettings } from '../game/settings.js';
import { ending } from '../sound/index.js';

/** Words land with the mixed sound, so these times and art/sound/ending.py belong together. Seconds. */
const WIN = { word: 0.55, laughs: [1.65, 1.95, 2.25, 2.55, 2.8], shout: 3.1, end: 4.9 };
const LOSE = { word: 0.95, boos: [1.7, 1.95, 2.25, 2.6, 2.95], splats: [1.85, 2.2, 2.7, 3.1], laughs: [3.45, 3.75, 4.05, 4.35, 4.65], end: 5.7 };

const PAPERS = ['#A93B2B', '#232C55', '#26786B', '#F7F4EF', '#7E3454', '#2F6B45'];
const at = (t: number, more: Record<string, string | number> = {}) => ({ animationDelay: `${t}s`, ...more }) as CSSProperties;

/** The whole screen, for a few seconds: a party for the winner, a booing crowd for everyone else. A tap ends it. */
export function Ending({ won, name, onDone }: { won: boolean; name: string; onDone: () => void }) {
  const less = lessMotion(useSettings());
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const hush = ending(won);
    const t = setTimeout(() => done.current(), (less ? 2.5 : won ? WIN.end : LOSE.end) * 1000);
    return () => { clearTimeout(t); hush(); };
  }, [won, less]);
  return (
    <button type="button" className={`ending ${won ? 'won' : 'lost'} ${less ? 'calm' : ''}`} onClick={onDone} aria-label={`${won ? 'You win.' : `You lose. ${name} wins.`} Tap to see the numbers.`}>
      {won ? <Win /> : <Lose name={name} />}
      <span className="on">Tap to see the numbers</span>
    </button>
  );
}

const letters = (text: string, from: number, gap: number) => [...text].map((ch, i) => <i key={i} style={at(from + i * gap, { '--i': i, '--turn': `${[-9, 6, -5, 8, -7, 5, -10, 9][i % 8]}deg` })}>{ch === ' ' ? '\u00a0' : ch}</i>);

function Win() {
  return (
    <>
      <svg className="rays" viewBox="-100 -100 200 200" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => <polygon key={i} points="0,0 -13,-150 13,-150" transform={`rotate(${i * 30})`} />)}
      </svg>
      <span className="paper-rain" aria-hidden="true">
        {Array.from({ length: 54 }, (_, i) => {
          const note = i % 3 === 0;
          return <b key={i} className={note ? 'note' : ''} style={at(0.4 + ((i * 37) % 54) / 54 * 2.4, { left: `${(i * 61) % 100}%`, '--sway': `${((i * 29) % 9 - 4) * 3}vw`, '--spin': `${((i * 53) % 7 - 3) * 200}deg`, animationDuration: `${1.9 + (i % 5) * 0.32}s`, ...(note ? {} : { background: PAPERS[i % PAPERS.length]! }) })}>{note ? '10' : ''}</b>;
        })}
      </span>
      <span className="big" aria-hidden="true"><span>{letters('YOU', WIN.word, 0.05)}</span><span>{letters('WIN!', WIN.word + 0.18, 0.05)}</span></span>
      <span className="ha" aria-hidden="true">{WIN.laughs.map((t, i) => <i key={i} style={at(t, { '--turn': `${[-8, 5, -4, 9, -6][i]}deg` })}>HA</i>)}</span>
      <span className="shout" aria-hidden="true" style={at(WIN.shout)}>LET'S GO!</span>
    </>
  );
}

const BOO = [[5, 15, -12], [66, 14, 9], [8, 69, 8], [60, 72, -9], [36, 20, 4]] as const;
const SPLAT = [[17, 35, 0.95], [84, 47, 1.2], [44, 60, 0.85], [82, 29, 0.65]] as const;

function Lose({ name }: { name: string }) {
  return (
    <>
      <span className="big" aria-hidden="true"><span>{letters('YOU', LOSE.word, 0.07)}</span><span>{letters('LOSE', LOSE.word + 0.25, 0.07)}</span></span>
      {LOSE.splats.map((t, i) => <Tomato key={i} t={t} x={SPLAT[i]![0]} y={SPLAT[i]![1]} size={SPLAT[i]![2]} left={i % 2 === 0} />)}
      {LOSE.boos.map((t, i) => <span key={i} className="boo" aria-hidden="true" style={at(t, { left: `${BOO[i]![0]}%`, top: `${BOO[i]![1]}%`, '--turn': `${BOO[i]![2]}deg`, '--from': i % 2 ? '60vw' : '-60vw' })}>BOO!</span>)}
      <span className="ha" aria-hidden="true">{LOSE.laughs.map((t, i) => <i key={i} style={at(t, { '--turn': `${[7, -6, 9, -5, 6][i]}deg` })}>HA</i>)}</span>
      <span className="who" aria-hidden="true" style={at(LOSE.word + 0.6)}>{name} wins</span>
    </>
  );
}

/** Thrown from the crowd, and it stays where it lands. */
function Tomato({ t, x, y, size, left }: { t: number; x: number; y: number; size: number; left: boolean }) {
  const box = { left: `${x}%`, top: `${y}%`, '--size': size, '--fx': left ? '-70vw' : '70vw' } as CSSProperties;
  return (
    <span className="tomato" style={box} aria-hidden="true">
      <svg className="whole" viewBox="-50 -50 100 100" style={at(t - 0.32)}><circle r="26" fill="#C2402D" /><path d="M0-22 L-14-31 L-4-27 L0-38 L5-27 L15-30 Z" fill="#2F6B45" /></svg>
      <svg className="splat" viewBox="-50 -50 100 100" style={at(t)}>
        <path fill="#C2402D" d="M-4-34 C6-40 10-30 17-30 C27-33 33-24 28-15 C40-14 42-2 31 3 C40 12 31 24 22 20 C22 31 10 36 4 27 C-3 38 -16 33 -14 23 C-26 28 -36 18 -27 9 C-41 7 -40 -8 -28 -9 C-35 -20 -24 -30 -15 -25 C-13 -32 -9 -34 -4-34 Z" />
        <path fill="#C2402D" d="M-3 25 h7 v17 a3.5 3.5 0 0 1 -7 0 Z M13 17 h5 v14 a2.5 2.5 0 0 1 -5 0 Z" />
        <circle cx="38" cy="-27" r="4" fill="#C2402D" /><circle cx="-39" cy="-24" r="3" fill="#C2402D" /><circle cx="-36" cy="27" r="4" fill="#C2402D" />
        <g fill="#EBC9A0"><ellipse cx="-8" cy="-8" rx="2" ry="3.4" transform="rotate(30 -8 -8)" /><ellipse cx="9" cy="-12" rx="2" ry="3.4" transform="rotate(-25 9 -12)" /><ellipse cx="11" cy="8" rx="2" ry="3.4" transform="rotate(50 11 8)" /><ellipse cx="-11" cy="10" rx="2" ry="3.4" transform="rotate(-40 -11 10)" /></g>
      </svg>
    </span>
  );
}
