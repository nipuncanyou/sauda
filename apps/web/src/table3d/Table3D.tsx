import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TableProps } from '../scene/types.ts';
import { appFaces } from './appFaces.ts';
import type { FaceSource } from './faces.ts';
import { Stage, type Tier } from './stage.ts';

export interface Table3DSetup {
  /** Where card pictures come from. Without configureTable3D: the same drawings as the flat table. */
  faces?: FaceSource;
  /** Folder of the table's own files, with a slash at the end. */
  base?: string;
  /** Omit to decide by memory and measured frame time. Given, it stays. */
  tier?: Tier;
  /** Called when 3D cannot go on: no WebGL2, files missing, or the context lost twice. Show the DOM table instead. */
  onGiveUp?: (why: string) => void;
  onReady?: () => void;
}
let setup: Table3DSetup = {};
/** Without a listener, tell the page in the one language it already understands (render/tier.ts counts lost contexts). */
const giveUp = () => { for (let i = 0; i < 2; i++) document.dispatchEvent(new Event('webglcontextlost')); };
export const configureTable3D = (s: Table3DSetup) => { setup = s; };
/** For tests and the harness only. */
export const live: { stage: Stage | null } = { stage: null };

/** High on a computer with room to spare, otherwise medium. Measured frames can still lower it. */
const guess = (): Tier => (((navigator as { deviceMemory?: number }).deviceMemory ?? 4) >= 8 && innerWidth >= 1000 ? 'high' : 'medium');
const FLAG = 'sauda:3d-starting';
/** False if the last 3D start never finished, which on iOS usually means the tab was killed for memory. Research, decision 7.8. */
export const mayStart3D = () => { try { return localStorage.getItem(FLAG) === null && typeof WebGL2RenderingContext !== 'undefined'; } catch { return typeof WebGL2RenderingContext !== 'undefined'; } };
const flag = (on: boolean) => { try { if (on) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* private mode: nothing to remember */ } };
/** Lets a player who chose 3D by hand try again. */
export const allow3D = () => flag(false);

export function Table3D(props: TableProps) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), now = useRef(props), lost = useRef(0);
  const [build, rebuild] = useState(0), [shown, show] = useState(false), tier = useRef<Tier | null>(null);
  now.current = props;

  useLayoutEffect(() => {
    const el = box.current; if (!el) return; const s = setup;
    // A fresh canvas each time: a lost context cannot be used again, and neither can a disposed one.
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; el.append(canvas);
    let st: Stage, over = false; flag(true);
    const quit = (why: string) => { if (over) return; over = true; flag(false); console.warn('table3d: gave up,', why); (s.onGiveUp ?? giveUp)(why); };
    try { st = new Stage(canvas, { faces: s.faces ??= appFaces(), base: s.base ?? '/table3d/', tier: tier.current ?? s.tier ?? guess(), pinned: !!s.tier, onBeatDone: (id) => now.current.onBeatDone(id) }); } catch { quit('no WebGL2'); canvas.remove(); return; }
    stage.current = live.stage = st;
    st.onTier = (t) => { tier.current = t; };
    st.onTooSlow = () => quit('frames too slow');
    const fit = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) { st.resize(r.width, r.height, devicePixelRatio || 1); st.update(now.current); } };
    fit(); if (build > 0) st.motion.finish(); // rebuilt mid-game: carry on from rest, and let the queue move on
    const ro = new ResizeObserver(fit); ro.observe(el);
    const gone = (e: Event) => { e.preventDefault(); if (over) return; if (++lost.current >= 2) quit('context lost twice'); else { over = true; show(false); setTimeout(() => rebuild((n) => n + 1), 250); } };
    canvas.addEventListener('webglcontextlost', gone);
    // Nobody is watching: end any beat now so the queue does not stall.
    const hide = () => { if (document.hidden) st.motion.finish(); else st.wake(); }; document.addEventListener('visibilitychange', hide);
    st.load().then(() => { if (over) return; show(true); s.onReady?.(); setTimeout(() => { if (!over) flag(false); }, 1500); }, (e: unknown) => quit(e instanceof Error ? e.message : 'load failed'));
    return () => { over = true; flag(false); ro.disconnect(); document.removeEventListener('visibilitychange', hide); canvas.removeEventListener('webglcontextlost', gone); st.dispose(); canvas.remove(); if (live.stage === st) live.stage = null; stage.current = null; };
  }, [build]);

  useEffect(() => { stage.current?.update(props); }, [props.scene, props.slots, props.drag, props.lifted, props.raised, props.reducedMotion]);
  return <div ref={box} aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#2A1A11', pointerEvents: 'none' }}><div style={{ position: 'absolute', inset: 0, zIndex: 1, background: '#2A1A11', opacity: shown ? 0 : 1, transition: 'opacity 240ms' }} /></div>;
}
