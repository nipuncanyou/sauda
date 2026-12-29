import { useState } from 'react';
import { CardFace } from '../render/CardFace.js';
import { Surface } from '../render/Surface.js';
import { WORDMARK } from '../render/wordmark.js';
import { randomSeed } from '../table/rng.js';
import { lastSetup } from '../game/modes.js';
import { hasLearned, markLearned, savedName } from '../game/settings.js';
import { codeInAddress, enter, learn, openSheet, practise, setGame, useGame } from '../game/store.js';
import { Sheet } from './Sheet.js';
import { useSize } from './useSize.js';

export const Wordmark = () => (
  <svg className="wordmark" viewBox={WORDMARK.viewBox} role="img" aria-label="Sauda" fill="currentColor">
    <path d={WORDMARK.letters} /><path transform={`translate(${WORDMARK.d.x} 0)`} d={WORDMARK.d.path} />
  </svg>
);

export function Landing() {
  const busy = useGame((s) => s.busy);
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(codeInAddress);
  const [joining, setJoining] = useState(!!codeInAddress());
  const [missing, setMissing] = useState(false);
  const [first, setFirst] = useState(() => !hasLearned());
  const pass = () => { markLearned(); setFirst(false); };
  const size = useSize(1);
  const { width: W, height: H } = size;
  const cloth = { x: 0, y: H * 0.1, width: W, height: Math.min(H * 0.34, W * 0.62, 340) };

  const withName = (go: (n: string) => void) => {
    const n = name.trim();
    if (!n) { setMissing(true); document.getElementById('name')?.focus(); return; }
    go(n);
  };
  const clean = (s: string) => s.toUpperCase().replace(/^.*\/R\//, '').replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);
  return (
    <main className="landing">
      <div className="landing-art" aria-hidden="true">
        <Surface width={W} height={H} runner={cloth} />
        <Dealt W={W} H={H} />
      </div>
      <h1 style={{ top: cloth.y, height: cloth.height }}><Wordmark /></h1>
      <form className="landing-form" style={{ top: cloth.y + cloth.height }} onSubmit={(e) => { e.preventDefault(); withName((n) => void enter(n, joining && code.length === 6 ? code : null)); }}>
        <label htmlFor="name">{missing && !name.trim() ? 'Type your name first' : 'Your name'}</label>
        <input id="name" value={name} maxLength={20} autoComplete="nickname" autoCapitalize="words" spellCheck={false} aria-invalid={missing && !name.trim()} onChange={(e) => setName(e.target.value)} />
        {joining ? (
          <>
            <label htmlFor="code">Table code</label>
            <input id="code" className="code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setCode(clean(e.target.value))} />
            <button type="submit" className="main" disabled={busy || code.length !== 6}>{busy ? 'Connecting' : 'Join the table'}</button>
            <button type="button" onClick={() => setJoining(false)}>Start a new table instead</button>
          </>
        ) : (
          <>
            <button type="submit" className="main" disabled={busy}>{busy ? 'Connecting, this can take a minute' : 'Play with friends'}</button>
            <button type="button" className="second" onClick={() => withName((n) => practise({ name: n, bots: 2, ...(testOptions()), ...(lastSetup() ? { settings: { ...lastSetup()!, locked: false } } : {}) }))}>Play against the computer</button>
            <button type="button" onClick={() => setJoining(true)}>I have a table code</button>
          </>
        )}
        <nav>
          <button type="button" onClick={learn}>Tutorial</button>
          <button type="button" onClick={() => openSheet('help')}>How to play</button>
          <button type="button" onClick={() => setGame({ screen: 'stats' })}>Past games</button>
          <button type="button" onClick={() => openSheet('settings')}>Settings</button>
        </nav>
      </form>
      {first && (
        <Sheet title="New to Sauda?" name="menu" onClose={pass}>
          <p>Collect sets of property before your friends do. The tutorial is a short game that shows you how, in about 2 minutes.</p>
          <div className="big-answers"><button type="button" className="main" onClick={learn}>Start the tutorial</button><button type="button" onClick={pass}>Skip tutorial</button></div>
        </Sheet>
      )}
    </main>
  );
}

/** ?seed= and ?pace= fix the shuffle and hurry the bots, for tests. */
function testOptions() {
  const q = new URLSearchParams(location.search);
  const seed = q.get('seed'); const pace = q.get('pace');
  return { ...(seed ? { seed } : {}), ...(pace ? { pace: Number(pace) } : {}) };
}

/** Five hands lie face down round the edge, waiting. */
function Dealt({ W, H }: { W: number; H: number }) {
  const w = Math.max(44, Math.min(W * 0.13, 104));
  const spots: [number, number, number][] = W > H
    ? [[0.08, 0.72, 74], [0.92, 0.72, -74], [0.2, 0.985, 12], [0.8, 0.985, -12], [0.5, 0.02, 180]]
    : [[0.5, 0.015, 180], [-0.03, 0.6, 82], [1.03, 0.6, -82], [0.16, 1, 14], [0.84, 1, -14]];
  return <>{spots.map(([x, y, r], k) => (
    <div key={k} className="dealt" style={{ left: W * x, top: H * y, transform: `rotate(${r}deg)` }}>
      {Array.from({ length: 5 }, (_, i) => <span key={i} style={{ width: w, height: w * 1.397, left: -w / 2 + (i - 2) * w * 0.24, top: -w * 0.7 + Math.abs(i - 2) * w * 0.05, transform: `rotate(${(i - 2) * 6}deg)` }}><CardFace card={null} size="small" /></span>)}
    </div>
  ))}</>;
}
export { randomSeed };
