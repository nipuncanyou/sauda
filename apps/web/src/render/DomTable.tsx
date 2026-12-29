import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useMotionValue, type AnimationPlaybackControls } from 'framer-motion';
import { card, GROUP_INFO, type Group } from '@sauda/contracts';
import { isBuilding } from '../scene/queue.js';
import { poseIn, RATIO, type Pose } from '../scene/poses.js';
import { timingOf } from '../scene/timing.js';
import { zoneKey, type Scene, type SceneCard, type SlotBox, type TableProps } from '../scene/types.js';
import { CardFace, sizeFor } from './CardFace.js';
import { Surface } from './Surface.js';

interface Extra { runner: { x: number; y: number; width: number; height: number }; width: number; height: number }

/** The table with flat cards. Draws only: every target, label and word is a layer above this. */
export function DomTable({ scene, slots, drag, lifted, raised, reducedMotion, onBeatDone, runner, width, height }: TableProps & Extra) {
  const { beat } = scene;
  const timing = beat ? timingOf(beat, reducedMotion) : null;

  const done = useRef(onBeatDone);
  done.current = onBeatDone;
  useEffect(() => {
    if (!beat) return;
    const t = setTimeout(() => done.current(beat.id), timing!.total * 1000);
    return () => clearTimeout(t);
    // One timer per beat, whatever else changes meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.id]);

  const sets = useMemo(() => setFacts(scene), [scene]);
  const origin = (c: SceneCard): Pose | null => {
    if (!beat?.cards.includes(c.key)) return null;
    const from = beat.kind === 'deal' || beat.kind === 'draw' ? slots.get('draw') : slots.get(`hand:${beat.from}`) ?? slots.get('draw');
    return from ? { x: from.x + from.width / 2, y: from.y + from.height / 2, w: from.cardWidth, r: 0, z: 0 } : null;
  };

  const winner = beat?.kind === 'win' ? beat.to : null;
  return (
    <div className="table-art" aria-hidden="true">
      <Surface width={width} height={height} runner={runner} />
      <div className="cards">
      {scene.cards.map((c) => {
        const slot = slots.get(zoneKey(c.zone));
        if (!slot || buried(c)) return null;
        const facts = c.zone.at === 'set' ? sets.get(zoneKey(c.zone)) : undefined;
        const pose = poseIn(c, slot, facts?.buildings ?? 0);
        const order = beat ? beat.cards.indexOf(c.key) : -1;
        const top = facts && facts.top === c.key;
        const up = lifted === c.key || raised?.has(c.key);
        const wins = winner !== null && c.zone.at === 'set' && c.zone.seat === winner && facts!.full;
        const place = drag?.key === c.key ? { ...pose, x: drag.x, y: drag.y, r: Math.max(-8, Math.min(8, (drag.x - pose.x) / 9)), z: 900 }
          : up ? { ...pose, y: pose.y - pose.w * RATIO * 0.06 } : pose;
        return (
          <Flat
            key={c.key} c={c} x={place.x} y={place.y} w={place.w} r={place.r} z={place.z}
            held={facts && (top ? facts.held : 0)} rent={top && facts.full ? facts.rent : undefined}
            scale={drag?.key === c.key || lifted === c.key ? 1.06 : wins ? 1.12 : 1}
            follow={drag?.key === c.key} origin={origin(c)} less={reducedMotion}
            delay={order >= 0 ? order * timing!.gap : 0} move={order >= 0 ? timing!.move : 0} arc={order >= 0 && beat!.kind !== 'nahi'}
            dim={winner !== null && !wins}
          />
        );
      })}
      {beat?.kind === 'setComplete' && <Stamp scene={scene} slots={slots} less={reducedMotion} />}
      {beat?.kind === 'nahi' && !reducedMotion && <div key={beat.id} className="dim-flash" />}
      </div>
    </div>
  );
}

interface Facts { held: number; full: boolean; rent: number; buildings: number; top: string }
/** What the top card of each set says. Rent here is only what the card and its buildings print. */
function setFacts(scene: Scene): Map<string, Facts> {
  const out = new Map<string, Facts & { group: Group }>();
  for (const c of scene.cards) {
    if (c.zone.at !== 'set') continue;
    const k = zoneKey(c.zone);
    const f = out.get(k) ?? { held: 0, full: false, rent: 0, buildings: 0, top: '', group: c.zone.group };
    if (isBuilding(c.key as string)) { f.buildings++; f.rent += card(c.key as string).value; } else { f.held++; f.top = c.key; }
    out.set(k, f);
  }
  for (const f of out.values()) {
    const { size, rent } = GROUP_INFO[f.group];
    f.full = f.held >= size;
    f.rent += rent[Math.min(size, Math.max(1, f.held)) - 1]!;
  }
  return out;
}

/** Cards deep in a pile are only its thickness. */
const buried = (c: SceneCard): boolean => {
  const depth = c.of - 1 - c.index;
  return (c.zone.at === 'draw' && depth > 5) || (c.zone.at === 'bank' && depth > 5) || (c.zone.at === 'discard' && depth > 2);
};

interface FlatProps {
  c: SceneCard; x: number; y: number; w: number; r: number; z: number; scale: number;
  held: number | undefined; rent: number | undefined; follow: boolean; origin: Pose | null; less: boolean;
  delay: number; move: number; arc: boolean; dim: boolean;
}

/** One card. Always starts from where it is, so anything can interrupt it. */
const Flat = memo(function Flat({ c, x, y, w, r, z, scale, held, rent, follow, origin, less, delay, move, arc, dim }: FlatProps) {
  const from = origin ?? { x, y, w, r };
  const mx = useMotionValue(from.x);
  const my = useMotionValue(from.y);
  const mr = useMotionValue(from.r);
  const ms = useMotionValue(from.w / w);
  const flip = useMotionValue(1);
  const fade = useMotionValue(1);
  const el = useRef<HTMLDivElement>(null);
  const last = useRef({ w, first: true, followed: false });
  const running = useRef<AnimationPlaybackControls[]>([]);

  useLayoutEffect(() => {
    running.current.forEach((a) => a.stop());
    const was = last.current;
    ms.set((ms.get() * (was.first ? w : was.w)) / w);
    const dropped = was.followed && !follow;
    last.current = { w, first: false, followed: follow };
    const at = el.current!;
    if (follow) {
      at.style.zIndex = '900';
      mx.set(x); my.set(y); mr.set(r); ms.set(scale);
      return;
    }
    if (mx.get() === x && my.get() === y && mr.get() === r && ms.get() === scale) { at.style.zIndex = String(z); return; }
    if (less) {
      mx.set(x); my.set(y); mr.set(r); ms.set(scale);
      at.style.zIndex = String(z);
      running.current = [animate(fade, [0.25, 1], { duration: 0.12 })];
      return;
    }
    const far = Math.hypot(mx.get() - x, my.get() - y);
    at.style.zIndex = move || dropped ? String(600 + (z % 100)) : String(z);
    const settle = () => { at.style.zIndex = String(z); };
    if (move) {
      const t = { duration: move, delay, ease: [0.3, 0, 0.2, 1] as const };
      const rise = arc ? Math.min(70, far * 0.16) : 0;
      running.current = [
        animate(mx, x, t), animate(mr, r, t),
        animate(my, rise > 6 ? [my.get(), Math.min(my.get(), y) - rise * 0.4 + Math.abs(my.get() - y) * 0.35, y] : y, t),
        // A small settle as it touches down.
        animate(ms, [ms.get(), scale * 1.04, scale], { ...t, times: [0, 0.82, 1], onComplete: settle }),
      ];
    } else {
      const t = dropped ? { type: 'spring' as const, stiffness: 320, damping: 28, restDelta: 0.5, restSpeed: 8 } : { duration: 0.18, ease: [0.2, 0, 0, 1] as const };
      running.current = [animate(mx, x, t), animate(my, y, t), animate(mr, r, t), animate(ms, scale, { duration: 0.12, onComplete: settle })];
    }
    // `delay`, `move` and `arc` describe this change; on their own they are not one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y, w, r, z, scale, follow, less]);

  // Turn the card over half way through its flight.
  const [shown, setShown] = useState({ card: c.card, up: c.faceUp });
  useEffect(() => {
    if (shown.up === c.faceUp && shown.card === c.card) return;
    if (less || shown.up === c.faceUp) { setShown({ card: c.card, up: c.faceUp }); return; }
    const a = animate(flip, 0, { duration: 0.11, delay: delay + move * 0.35, onComplete: () => { setShown({ card: c.card, up: c.faceUp }); animate(flip, 1, { duration: 0.11 }); } });
    return () => { a.stop(); flip.set(1); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.card, c.faceUp]);

  const h = w * RATIO;
  return (
    <motion.div ref={el} className={dim ? 'flat dim' : 'flat'} data-key={c.key} data-zone={zoneKey(c.zone)} style={{ x: mx, y: my, rotate: mr, scale: ms, opacity: fade }}>
      <motion.div className="flat-card" style={{ width: w, height: h, left: -w / 2, top: -h / 2, scaleX: flip }}>
        <CardFace card={shown.up ? shown.card : null} size={sizeFor(w)} as={c.as} held={held} rent={rent} />
      </motion.div>
    </motion.div>
  );
});

function Stamp({ scene, slots, less }: { scene: Scene; slots: ReadonlyMap<string, SlotBox>; less: boolean }) {
  const b = scene.beat!;
  const zone = scene.cards.findLast((c) => c.zone.at === 'set' && c.zone.seat === b.to && c.zone.group === b.group)?.zone;
  const slot = zone && slots.get(zoneKey(zone));
  if (!slot) return null;
  const s = Math.max(30, Math.min(84, slot.height * 0.62));
  return (
    <motion.div className="stamp" style={{ left: slot.x + slot.width / 2 - s / 2, top: slot.y + slot.height / 2 - s / 2, width: s, height: s }}
      initial={less ? { opacity: 0 } : { scale: 1.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: less ? 0.12 : 0.16, ease: [0.5, 0, 1, 0.6] }}>
      <svg viewBox="-60 -60 120 120" width="100%" height="100%"><path d="M0 -58L17 -41H41V-17L58 0L41 17V41H17L0 58L-17 41H-41V17L-58 0L-41 -17V-41H-17z" fill="#B8923F" stroke="#141110" strokeWidth="2" /><text y="11" textAnchor="middle" fontFamily="Fraunces" fontWeight="700" fontSize="32" fill="#141110">Full</text></svg>
    </motion.div>
  );
}
