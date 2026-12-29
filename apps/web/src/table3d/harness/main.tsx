import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { TableProps } from '../../scene/types.ts';
import { CardFace, FaceDefs, sizeFor } from '../../render/CardFace.tsx';
import { configureTable3D, Table3D } from '../index.ts';
import { live } from '../Table3D.tsx';
import { placeCard, setFacts } from '../layout.ts';
import { zoneKey } from '../../scene/types.ts';
import '../../styles.css';
import { act, newGame, sceneOf, slotsFor, type Game, type Move } from './scenes.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const giveUps: string[] = [];
configureTable3D({ ...(q.get('tier') ? { tier: q.get('tier') as 'high' } : {}), onGiveUp: (w) => { giveUps.push(w); console.warn('gave up:', w); }, onReady: () => { H.ready = true; } });

const start = () => newGame(num('players', 2), { decks: num('decks', 1), open: q.has('open'), shut: q.has('shut'), ...(q.has('hand') ? { hand: num('hand', 7) } : {}), ...(q.has('bank') ? { bank: num('bank', 3) } : {}), ...(q.has('sets') ? { sets: num('sets', 3) } : {}) });
let game: Game = start(), set: (p: Partial<TableProps>) => void = () => {};
const H = {
  ready: false, done: [] as number[], giveUps, live, last: null as TableProps | null,
  act(m: Move) { const [g, s] = act(game, m); game = g; set({ scene: s, slots: slotsFor(g, innerWidth, innerHeight) }); return s.beat!.id; },
  reset() { game = start(); set({ scene: sceneOf(game), slots: slotsFor(game, innerWidth, innerHeight), drag: null, lifted: null }); },
  drag(key: string | null, x = 0, y = 0) { set({ drag: key ? { key, x, y } : null }); }, lift(key: string | null) { set({ lifted: key }); }, reduced(v: boolean) { set({ reducedMotion: v }); },
  /** Drags like a finger would: `n` steps of 16 ms, moving the stage's clock by hand. */
  async pull(i: number, x0: number, y0: number, x: number, y: number, n = 24, settle = 30) { const k = H.hand()[i]!, wait = () => new Promise((r) => setTimeout(r)); for (let j = 0; j <= n; j++) { H.drag(k, x0 + ((x - x0) * j) / n, y0 + ((y - y0) * j) / n); await wait(); live.stage!.advance(1 / 60); } for (let j = 0; j < settle; j++) live.stage!.advance(1 / 60); },
  hand: () => game.spots.get('hand:0')![1],
  places: () => H.last!.scene.cards.map((c) => [c.key, placeCard(c, H.last!.slots, setFacts(H.last!.scene)), c.zone.at, c.index, c.of] as const),
};
(window as unknown as { H: typeof H }).H = H;

function App() {
  const [p, put] = useState<Omit<TableProps, 'onBeatDone'>>(() => ({ scene: sceneOf(game), slots: slotsFor(game, innerWidth, innerHeight), drag: null, lifted: null, reducedMotion: false }));
  useEffect(() => { set = (x) => put((o) => ({ ...o, ...x })); const f = () => set({ slots: slotsFor(game, innerWidth, innerHeight) }); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const full = { ...p, onBeatDone: (id: number) => { H.done.push(id); } }; H.last = full;
  return <><Table3D {...full} />{q.has('dom') && <Dom p={full} />}{q.has('ui') && <div style={{ position: 'fixed', left: 8, top: 8, display: 'flex', gap: 4, flexWrap: 'wrap' }}>{(['draw', 'play', 'rivalPlay', 'pay', 'steal', 'swap', 'nahi', 'setComplete', 'shuffle', 'turn', 'win', 'deal'] as Move[]).map((m) => <button key={m} onClick={() => H.act(m)}>{m}</button>)}<button onClick={() => H.reset()}>reset</button></div>}</>;
}
/** The same cards as DOM, for comparing sharpness and position. */
function Dom({ p }: { p: TableProps }) {
  const f = setFacts(p.scene);
  return <><FaceDefs />{p.scene.cards.map((c) => { const at = placeCard(c, p.slots, f); if (!at) return null; const h = at.width * 88 / 63, s = f.get(zoneKey(c.zone)), top = s?.top === c.key;
    return <div key={c.key} className="flat-card" style={{ position: 'absolute', left: at.x - at.width / 2, top: at.y - h / 2, width: at.width, height: h, transform: at.turn ? `rotate(${at.turn}rad)` : undefined, lineHeight: 0 }}><CardFace card={c.card} size={sizeFor(at.width)} as={c.as} held={top ? s!.held : undefined} rent={top && s!.full ? s!.rent : undefined} /></div>; })}</>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
