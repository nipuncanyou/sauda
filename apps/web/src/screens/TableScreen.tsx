import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { card, GROUP_INFO, type CardId, type GameEvent, type StateView } from '@sauda/contracts';
import { fullGroups, stateFromView } from '@sauda/rules';
import { DomTable } from '../render/DomTable.js';
import { layoutFor, type Layout, type Rect } from '../scene/layout.js';
import { poseIn, RATIO } from '../scene/poses.js';
import { sceneOf } from '../scene/scene.js';
import { timingOf } from '../scene/timing.js';
import { zoneKey, type Scene, type TableProps } from '../scene/types.js';
import { land, lift, playBeat } from '../sound/index.js';
import { dropOn, legalFor, nextStep, type Place } from '../game/flow.js';
import { lessMotion, useSettings } from '../game/settings.js';
import { follow, openSheet, play, putDown, read, setGame, showBeatDone, toggle, useGame } from '../game/store.js';
import { askOf, cardLabel, cardsWord, castOf, colour, crore, list, say } from '../game/words.js';
import { Table3D, useTier } from '../render/tier.js';
import { LogLines } from './Log.js';
import { Slip } from './Slip.js';
import { useSize } from './useSize.js';
import { MenuIcon } from './icons.js';

const at = (r: Rect) => ({ left: r.x, top: r.y, width: r.width, height: r.height });

export function TableScreen({ view }: { view: StateView }) {
  const queue = useGame((s) => s.queue);
  const flow = useGame((s) => s.flow);
  const drag = useGame((s) => s.drag);
  const sent = useGame((s) => s.sent);
  const lifted = useGame((s) => s.lifted);
  const picked = useGame((s) => s.picked);
  const log = useGame((s) => s.log);
  const linkUp = useGame((s) => s.linkUp);
  const elsewhere = useGame((s) => s.elsewhere);
  const notes = useGame((s) => s.notes);
  const lesson = useGame((s) => s.table?.lesson ?? false);
  const settings = useSettings();
  const less = lessMotion(settings);
  const size = useSize(settings.text);

  const scene = useMemo(() => sceneOf(view, queue), [view, queue]);
  const layout = useMemo(() => layoutFor(size, scene, view), [size, scene, view]);
  const legal = useMemo(() => legalFor(view), [view]);
  const step = useMemo(() => (flow ? nextStep(flow, legal, view) : null), [flow, legal, view]);
  const me = view.players[view.you]!;
  const mine = view.turn.seat === view.you;
  const target = view.pending?.targets.find((t) => t.seat === view.you);
  const answering = view.phase === 'reaction' && legal.length > 0 && !(sent?.action.type === 'accept' || sent?.action.type === 'nahi');
  const paying = target?.status === 'paying';
  const discarding = view.phase === 'discard' && mine;
  const cast = useMemo(() => castOf(view, notes), [view, notes]);

  // Sound is played against the picture, so it starts with the beat.
  const { beat } = scene;
  useEffect(() => {
    if (!beat) return;
    playBeat(beat, scene.seats.length, (seat) => scene.seats[seat]?.place ?? 0, timingOf(beat, less).lands);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.id]);

  // The pile draws for you if you do not reach for it.
  useEffect(() => {
    if (lesson || !mine || view.phase !== 'awaitDraw' || queue.current || queue.waiting.length) return;
    const t = setTimeout(() => play({ type: 'draw', seat: view.you }), 8000);
    return () => clearTimeout(t);
  }, [lesson, mine, view.phase, view.turn.number, view.you, queue]);

  // The result comes up once the last beat has been seen, or at once if it was skipped.
  const over = view.phase === 'over';
  useEffect(() => {
    if (!over || queue.current || queue.waiting.length) return;
    const t = setTimeout(() => setGame({ ended: true, lifted: null, flow: null }), 250);
    return () => clearTimeout(t);
  }, [over, queue]);

  // Only cards the player tapped are ever held up.
  const raised = useMemo(() => (discarding ? new Set<string>(picked) : undefined), [discarding, picked]);

  const held = drag ?? sent?.at ?? null;
  const tableProps: TableProps = {
    scene, slots: layout.slots, drag: held, lifted, ...(raised ? { raised: raised as ReadonlySet<CardId> } : {}), reducedMotion: less, onBeatDone: showBeatDone,
  };

  const hand = scene.cards.filter((c) => c.zone.at === 'hand' && c.zone.seat === view.you && c.card !== null);
  const places = usePlaces(layout, view);
  const dropping = drag ? places.map((p) => ({ ...p, result: dropOn(p.place, drag.key as CardId, legal, view) })) : null;
  const under = drag && dropping ? dropping.find((p) => inside(p.rect, drag.x, drag.y)) : null;

  function drop(x: number, y: number) {
    const key = useGame.getState().drag!.key as CardId;
    const hit = places.find((p) => inside(p.rect, x, y));
    land(0, scene.seats.length);
    if (!hit) return setGame({ drag: null });
    const r = dropOn(hit.place, key, legal, view);
    if ('why' in r) return setGame({ drag: null });
    follow(r.flow, { key, x, y });
  }

  const asksSeat = step?.kind === 'ask' && step.facet === 'target' ? step.values.map(Number) : null;
  const line = captionOf(view, queue.current?.event ?? null, log, cast);
  // 1em on the table is one design pixel times the reading size.
  const type = { fontSize: `${layout.type}px` } as const;

  return (
    <main className={`table ${layout.kind} ${drag ? 'dragging' : ''}`} style={{ height: size.height }} onPointerDown={(e) => { if (e.target === e.currentTarget) putDown(); }}>
      <Art tableProps={tableProps} layout={layout} plain={settings.contrast} />
      <Announcer log={log} cast={cast} view={view} />

      <div className="labels" style={type}>
        {layout.seats.map((s) => (
          <SeatLabels key={s.seat} s={s} view={view} scene={scene} layout={layout} dim={asksSeat !== null && !asksSeat.includes(s.seat)} pick={asksSeat?.includes(s.seat) ?? false}
            onPick={(e) => (flow && asksSeat?.includes(s.seat) ? follow({ ...flow, picks: { ...flow.picks, target: String(s.seat) }, asked: [...flow.asked, 'target'] }) : openSheet({ seat: s.seat, set: setAt(layout, view, s.seat, e) }))} />
        ))}

        <button type="button" className="caption" style={at(layout.caption)} onClick={() => openSheet('log')}>
          {line.amount !== null && layout.runner.height >= 128 && <span className="felt-amount"><Count value={line.amount} less={less} /> crore</span>}
          <span className={`said ${line.text.length > 60 ? 'long' : ''}`}>{line.text}{!layout.log && line.text && <u>Last moves</u>}</span>
          {!view.pending && view.config.roundLimit > 0 && <small>{roundLine(view)}</small>}
        </button>

        {mine && view.phase === 'awaitDraw' && <button type="button" className="pile-button" aria-label="The pile. Take your cards." style={at(layout.slots.get('draw')!)} onClick={() => play({ type: 'draw', seat: view.you })} />}
        <span className="pile-count" style={under_(layout.slots.get('draw')!)}>{scene.cards.filter((c) => c.zone.at === 'draw').length} left</span>

        <button type="button" className="my-sets" style={at(layout.mySets)} onClick={(e) => openSheet({ seat: view.you, set: setAt(layout, view, view.you, e) })}
          aria-label={`Your properties. ${setWords(view, view.you)}`}>
          {!me.sets.length && <span className="hint">Properties you put on the table go here</span>}
        </button>

        <Status view={view} rect={layout.status} />
        <button type="button" className="bank" style={at(layout.bankBox)} aria-label={`Your bank, ${crore(bankOf(scene, view.you))}${view.config.moneyToWin ? `. You need ${view.config.moneyToWin} to win` : ''}. Complete sets, ${fullOf(view, view.you)} of ${view.config.setsToWin}`} onClick={() => openSheet({ seat: view.you })}>
          <span className="bank-text" style={{ left: layout.slots.get(`bank:${view.you}`)!.width + 12 }}>
            {layout.width / layout.type < 380 && view.config.moneyToWin > 0
              // Small phones: the note beside it says that this is money.
              ? <span><b><Count value={bankOf(scene, view.you)} less={less} />/{view.config.moneyToWin} Cr</b></span>
              : <span>Bank <b><Count value={bankOf(scene, view.you)} less={less} />{view.config.moneyToWin > 0 && ` of ${view.config.moneyToWin}`} crore</b></span>}
            <span>Sets <b>{fullOf(view, view.you)} of {view.config.setsToWin}</b></span>
          </span>
        </button>
        <div className="bar" style={at(layout.bar)}>
          <div className="actions">
            {mine && view.phase === 'awaitDraw' && <button type="button" className="end ready take" onClick={() => play({ type: 'draw', seat: view.you })}>Take {cardsWord(drawsNow(view))}</button>}
            {mine && view.phase === 'action' && !flow && <button type="button" className={`end ${view.turn.playsUsed >= view.config.playsPerTurn ? 'ready' : ''}`} onClick={() => play({ type: 'endTurn', seat: view.you })}>End turn</button>}
            <Tools view={view} log={!!layout.log} />
          </div>
        </div>
      </div>

      {asksSeat && layout.seats.filter((s) => !asksSeat.includes(s.seat)).map((s) => <div key={s.seat} className="veil" style={at(s.box)} />)}
      {dropping && <DropZones zones={dropping} hot={under ?? null} type={layout.type} />}

      <Hand cards={hand} slot={layout.slots.get(`hand:${view.you}`)!} lifted={lifted} picked={picked} choosing={discarding}
        onTap={(id) => { if (discarding) return toggle(id, [], me.handCount - view.config.handLimit); if (paying) return; if (lifted !== id) lift(); read(id); }}
        onDragStart={() => { lift(); setGame({ lifted: null, flow: null, sheet: null }); }}
        onDrag={(key, x, y) => setGame({ drag: { key, x, y } })} onDrop={drop} onCancel={() => setGame({ drag: null })} disabled={discarding || paying} />

      {!drag && <Slip view={view} legal={legal} step={step} layout={layout} answering={answering} paying={paying} discarding={discarding} />}

      {layout.log && (
        <aside className="log-column" style={at(layout.log)}>
          <header>
            <button type="button" onClick={() => openSheet('help')}>How to play</button>
            <button type="button" onClick={() => openSheet('cards')}>All cards</button>
            <button type="button" onClick={() => openSheet('menu')}>Menu</button>
          </header>
          <LogLines log={log} cast={cast} />
        </aside>
      )}
      {!linkUp && !elsewhere && <div className="link-down" role="status" style={{ top: layout.runner.y + layout.runner.height / 2 - 21, left: layout.runner.x + layout.runner.width / 2 }}>Reconnecting. Your seat is held.</div>}
      {beat?.kind === 'win' && <WinName name={reasonOf(log, view)} less={less} runner={layout.runner} />}
    </main>
  );
}

/* ---- the picture ------------------------------------------------------- */

function Art({ tableProps, layout, plain }: { tableProps: TableProps; layout: Layout; plain: boolean }) {
  const tier = useTier();
  const flat = <DomTable {...tableProps} runner={layout.runner} width={layout.width} height={layout.height} />;
  if (tier === 'low' || plain || !Table3D) return flat;
  return <Suspense fallback={flat}><Table3D {...tableProps} /></Suspense>;
}

/* ---- labels ------------------------------------------------------------- */

const around = (s: Rect) => at({ x: s.x - 6, y: s.y - 6, width: Math.max(44, s.width + 12), height: Math.max(44, s.height + 12) });
const under_ = (s: Rect) => ({ left: s.x, width: s.width, top: s.y + s.height + 1 });

/** Money seen to be in a bank: follows the cards, so it rolls as they land. */
const bankOf = (scene: Scene, seat: number) =>
  scene.cards.reduce((n, c) => n + (c.zone.at === 'bank' && c.zone.seat === seat && c.card ? card(c.card).value : 0), 0);

const roundLine = (view: StateView) => `Round ${Math.min(Math.ceil(view.turn.number / view.players.length), view.config.roundLimit)} of ${view.config.roundLimit}`;
const fullOf = (view: StateView, seat: number) => fullGroups(stateFromView(view).players[seat]!).length;

/** The set under the finger, so its rent can be shown. A key press asks for the whole table. */
function setAt(layout: Layout, view: StateView, seat: number, e: { clientX: number; clientY: number; detail: number }): string | undefined {
  if (!e.detail) return undefined;
  return view.players[seat]!.sets.find((s) => { const b = layout.slots.get(`set:${seat}:${s.id}`); return b && inside({ x: b.x - 3, y: b.y - 3, width: b.width + 6, height: b.height + 6 }, e.clientX, e.clientY); })?.id;
}
const setWords = (view: StateView, seat: number) => view.players[seat]!.sets.map((s) => `${colour(s.group)} ${s.cards.length} of ${GROUP_INFO[s.group].size}`).join(', ') || 'No properties yet';

const STATUS = { deciding: 'choosing', countered: 'said no', accepted: 'must pay', cancelled: 'safe', paying: 'paying', settled: 'done' } as const;

function SeatLabels({ s, view, scene, layout, dim, pick, onPick }: { s: Layout['seats'][number]; view: StateView; scene: Scene; layout: Layout; dim: boolean; pick: boolean; onPick: (e: MouseEvent) => void }) {
  const p = view.players[s.seat]!;
  const active = view.turn.seat === s.seat && view.phase !== 'over';
  const closed = view.config.closedBanks && view.phase !== 'over';
  const inHand = scene.cards.filter((c) => c.zone.at === 'hand' && c.zone.seat === s.seat).length;
  const inBank = scene.cards.filter((c) => c.zone.at === 'bank' && c.zone.seat === s.seat).length;
  const t = view.pending?.targets.find((x) => x.seat === s.seat);
  const waitsOnSource = view.pending?.source === s.seat && view.pending.targets.some((x) => x.status === 'countered');
  const text = (r: Rect) => ({ ...at(r), '--t': `${s.type}px` } as CSSProperties);
  const status = !p.connected ? 'away' : t ? STATUS[t.status] : waitsOnSource ? 'choosing' : null;
  const full = fullOf(view, s.seat);
  // Says why a player with every set has not won yet.
  const done = full >= view.config.setsToWin && view.phase !== 'over' ? 'Needs money to win' : `Sets ${full} of ${view.config.setsToWin}`;
  const total = crore(bankOf(scene, s.seat));
  const bank = closed ? `${cardsWord(p.bankCount)} in the bank` : `${crore(bankOf(scene, s.seat))} in the bank`;
  return (
    <>
      <div className={`seat-name ${active ? 'active' : ''}`} style={text(s.name)}>
        <span className="name">{p.name}</span>
        <em className={status ? 'now' : ''}>{status ?? done}</em>
      </div>
      <span className={`count ${view.config.openHands ? 'see' : ''}`} style={text(s.handCount)}>{s.long ? (view.config.openHands ? `See ${cardsWord(inHand)}` : `${cardsWord(inHand)} in hand`) : view.config.openHands ? `See ${inHand}` : `${inHand} in hand`}</span>
      <span className="count money" style={text(s.bankTotal)}>{closed ? (s.long ? `Bank: ${cardsWord(inBank)}` : `${inBank} in bank`) : s.long ? `Bank: ${total}` : total}</span>
      <button type="button" className={`seat ${pick ? 'pick' : ''} ${dim ? 'dimmed' : ''}`} style={at(grow(s.box, layout))} onClick={onPick} data-seat={s.seat}
        aria-label={`${p.name}. ${pick ? 'Choose. ' : ''}${status ? `${status}. ` : ''}${cardsWord(p.handCount)} in hand. ${bank}. ${done}. ${setWords(view, s.seat)}.`} />
    </>
  );
}
const grow = (r: Rect, l: Layout): Rect => { const p = l.kind === 'phone' ? 2 : 6; return { x: r.x - p, y: r.y - p, width: r.width + p * 2, height: r.height + p * 2 }; };

/** Seconds left in your turn once they run short, or null. */
function useTurnLeft(view: StateView): number | null {
  const table = useGame((s) => s.table)!;
  const [left, setLeft] = useState<number | null>(null);
  const { deadline } = view.turn;
  const mine = view.turn.seat === view.you;
  useEffect(() => {
    if (deadline === null || !mine || view.phase === 'over') return setLeft(null);
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - table.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [deadline, mine, table, view.phase]);
  return left !== null && left <= 15 ? left : null;
}

const drawsNow = (view: StateView) => (view.hand.length ? view.config.drawPerTurn : Math.max(5, view.config.drawPerTurn));

/** Whose move it is and what you can do now. */
function statusOf(view: StateView): string {
  const name = (s: number) => view.players[s]!.name;
  const p = view.pending;
  if (view.phase === 'over') return '';
  if (p) {
    const on = (st: string) => p.targets.filter((t) => t.status === st).map((t) => t.seat);
    const choosing = [...new Set([...on('deciding'), ...(on('countered').length ? [p.source] : [])])];
    const wait = choosing.length ? choosing : on('paying');
    if (wait.includes(view.you)) return choosing.length ? 'You have to answer.' : 'You have to pay.';
    return wait.length ? `Waiting for ${list(wait.map(name))} to ${choosing.length ? 'answer' : 'pay'}.` : '';
  }
  if (view.turn.seat !== view.you) return `${name(view.turn.seat)}'s turn. Wait for yours.`;
  if (view.phase === 'awaitDraw') return `Your turn. First take ${cardsWord(drawsNow(view))}.`;
  if (view.phase === 'discard') return `Throw away ${cardsWord(view.hand.length - view.config.handLimit)}.`;
  const left = view.config.playsPerTurn - view.turn.playsUsed;
  if (left <= 0) return `You played ${cardsWord(view.config.playsPerTurn)}. End your turn.`;
  if (!view.hand.length) return 'You have no cards left. End your turn.';
  return `Your turn. You can play ${left} ${view.turn.playsUsed ? 'more ' : ''}${left === 1 ? 'card' : 'cards'}.`;
}
function Status({ view, rect }: { view: StateView; rect: Rect }) {
  const left = useTurnLeft(view);
  const me = view.players[view.you]!;
  const short = view.config.moneyToWin - (me.bank ?? []).reduce((n, id) => n + card(id).value, 0);
  const close = !view.pending && view.phase !== 'over' && short > 0 && fullOf(view, view.you) >= view.config.setsToWin;
  const text = left === null ? (close ? `You have the sets. Bank ${crore(short)} more to win.` : statusOf(view)) : `Your turn ends in ${left} ${left === 1 ? 'second' : 'seconds'}.`;
  return <p className={`status ${view.turn.seat === view.you ? 'mine' : ''} ${text.length > 40 ? 'long' : ''}`} style={at(rect)}>{text}</p>;
}

/** Help and the menu, always there. When time is short, more of it. */
function Tools({ view, log }: { view: StateView; log: boolean }) {
  const left = useTurnLeft(view);
  if (left !== null && view.turn.extensionsUsed < view.config.extensions && view.phase === 'action') return <button type="button" className="time" onClick={() => play({ type: 'extend', seat: view.you })}>More time</button>;
  if (log) return null;
  return (
    <>
      <button type="button" className="help" onClick={() => openSheet('help')}>Help</button>
      <button type="button" className="icon-button" aria-label="Menu" onClick={() => openSheet('menu')}><MenuIcon /></button>
    </>
  );
}

/** Numbers count, they do not cut. */
export function Count({ value, less }: { value: number; less: boolean }) {
  const [shown, setShown] = useState(value);
  const now = useRef(value);
  useEffect(() => {
    if (less) { now.current = value; setShown(value); return; }
    if (now.current === value) return;
    const t = setInterval(() => {
      const gap = value - now.current;
      now.current += Math.sign(gap) * Math.max(1, Math.floor(Math.abs(gap) / 5));
      setShown(now.current);
      if (now.current === value) clearInterval(t);
    }, 45);
    return () => clearInterval(t);
  }, [value, less]);
  return <>{shown}</>;
}

function captionOf(view: StateView, event: GameEvent | null, log: readonly GameEvent[], cast: ReturnType<typeof castOf>): { text: string; amount: number | null } {
  const p = view.pending;
  if (p) {
    const amount = p.effect.type === 'charge' ? p.effect.amount : null;
    if (event && event.type !== 'playedAction') return { text: say(event, cast) ?? '', amount };
    // What it means for you comes first; then for whoever it is about.
    const you = p.targets.some((t) => t.seat === view.you);
    return { text: askOf(p, view, you ? view.you : p.targets.length === 1 ? p.targets[0]!.seat : 'all'), amount };
  }
  const said = event && say(event, cast);
  if (said) return { text: said, amount: null };
  const last = log.findLast((e) => e.type !== 'turnStarted' && e.type !== 'charged' && say(e, cast));
  return { text: last ? say(last, cast)! : '', amount: null };
}

/** Says every move once, and what is asked of you at once. */
function Announcer({ log, cast, view }: { log: readonly GameEvent[]; cast: ReturnType<typeof castOf>; view: StateView }) {
  const [text, setText] = useState('');
  const from = useRef(log.at(-1)?.seq ?? -1);
  useEffect(() => {
    const fresh = log.filter((e) => e.seq > from.current);
    from.current = log.at(-1)?.seq ?? -1;
    const words = fresh.map((e) => say(e, cast)).filter(Boolean).join(' ');
    if (words) setText(words);
  }, [log, cast]);
  const t = view.pending?.targets.find((x) => x.seat === view.you && x.status === 'deciding');
  return (
    <>
      <div className="quiet" aria-live="polite">{text}</div>
      <div className="quiet" aria-live="assertive">{t && view.pending ? `${askOf(view.pending, view)} Say no, or let it happen.` : ''}</div>
    </>
  );
}

/** Why the game is over, in the fewest words. The ending itself shouts the rest. */
function reasonOf(log: readonly GameEvent[], view: StateView): string {
  const e = log.findLast((x) => x.type === 'won');
  if (e?.type !== 'won') return '';
  if (e.by !== 'sets') return e.by === 'rounds' ? 'Last round' : 'No cards left';
  const n = e.groups.length;
  return `${e.seat === view.you ? 'You have' : `${view.players[e.seat]!.name} has`} ${n} ${n === 1 ? 'set' : 'sets'}${e.money ? ` and ${crore(e.money)}` : ''}`;
}

function WinName({ name, less, runner }: { name: string; less: boolean; runner: Rect }) {
  return (
    <div className="win-name" style={at(runner)} aria-hidden="true">
      <span>{[...name].map((ch, i) => <i key={i} style={{ animationDelay: less ? '0s' : `${0.35 + i * 0.04}s` }}>{ch === ' ' ? '\u00a0' : ch}</i>)}</span>
    </div>
  );
}

/* ---- dropping ----------------------------------------------------------- */

const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
interface ZoneBox { place: Place; rect: Rect; name: string }

function usePlaces(layout: Layout, view: StateView): ZoneBox[] {
  return useMemo(() => {
    const sets = view.players[view.you]!.sets.flatMap((s): ZoneBox[] => {
      const slot = layout.slots.get(`set:${view.you}:${s.id}`);
      return slot ? [{ place: { at: 'set', group: s.group, setId: s.id }, rect: { x: slot.x - 4, y: slot.y - 4, width: slot.width + 8, height: slot.height + 8 }, name: GROUP_INFO[s.group].label }] : [];
    });
    return [
      { place: { at: 'bank' }, rect: layout.bankBox, name: 'Put it in the bank' },
      ...sets,
      { place: { at: 'sets' }, rect: layout.mySets, name: 'Put it on the table' },
      { place: { at: 'middle' }, rect: layout.runner, name: 'Play it' },
      ...layout.seats.map((s): ZoneBox => ({ place: { at: 'seat', seat: s.seat }, rect: s.box, name: view.players[s.seat]!.name })),
    ];
  }, [layout, view]);
}

function DropZones({ zones, hot, type }: { zones: (ZoneBox & { result: ReturnType<typeof dropOn> })[]; hot: ZoneBox | null; type: number }) {
  return (
    <div className="drops" style={{ fontSize: `${type}px` }} aria-hidden="true">
      {zones.map((z, i) => {
        const why = 'why' in z.result ? z.result.why : null;
        const on = hot !== null && hot.rect === z.rect;
        if (z.place.at === 'seat') return on || !why ? <div key={i} className={`drop seat-drop ${why ? 'no' : 'yes'} ${on ? 'on' : ''}`} style={at(z.rect)}>{on && why && <span>{why}</span>}</div> : null;
        if (z.place.at === 'set') return <div key={i} className={`drop set-drop ${why ? 'no' : 'yes'} ${on ? 'on' : ''}`} style={at(z.rect)} />;
        const text = z.place.at === 'sets' && hot?.place.at === 'set' ? (('why' in zones.find((x) => x.rect === hot.rect)!.result ? (zones.find((x) => x.rect === hot.rect)!.result as { why: string }).why : hot.name)) : why ?? z.name;
        return <div key={i} className={`drop at-${z.place.at} ${why ? 'no' : 'yes'} ${on ? 'on' : ''}`} style={at(z.rect)}><span>{text}</span></div>;
      })}
    </div>
  );
}

/* ---- your hand ----------------------------------------------------------- */

interface HandProps {
  cards: Scene['cards']; slot: NonNullable<ReturnType<Layout['slots']['get']>>; lifted: CardId | null; picked: readonly CardId[]; choosing: boolean; disabled: boolean;
  onTap: (id: CardId) => void; onDragStart: () => void; onDrag: (key: CardId, x: number, y: number) => void; onDrop: (x: number, y: number) => void; onCancel: () => void;
}

/** Real buttons, one per card, lying exactly over the drawn cards. Arrows walk along them. */
function Hand({ cards, slot, lifted, picked, choosing, disabled, onTap, onDragStart, onDrag, onDrop, onCancel }: HandProps) {
  const [focus, setFocus] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: CardId; pointer: number; x: number; y: number; dx: number; dy: number; dragging: boolean } | null>(null);
  const skipClick = useRef(false);
  const index = Math.min(focus, Math.max(0, cards.length - 1));

  // Putting a card down gives the keyboard its place back.
  const before = useRef(lifted);
  useLayoutEffect(() => {
    if (before.current && !lifted && (document.activeElement === document.body || document.activeElement === null)) (box.current?.children[index] as HTMLElement | undefined)?.focus({ preventScroll: true });
    before.current = lifted;
  }, [lifted, index]);

  const move = useCallback((to: number) => {
    setFocus(to);
    (box.current?.children[to] as HTMLElement | undefined)?.focus();
  }, []);

  function end(e: React.PointerEvent, cancelled: boolean) {
    const p = press.current;
    if (!p || p.pointer !== e.pointerId) return;
    press.current = null;
    if (!p.dragging) return;
    skipClick.current = true;
    setTimeout(() => { skipClick.current = false; }, 0);
    if (cancelled) onCancel(); else onDrop(e.clientX - p.dx, e.clientY - p.dy);
  }

  return (
    <div ref={box} className="hand" role="group" aria-label={`Your hand, ${cards.length} cards`}
      onKeyDown={(e) => {
        const n = cards.length;
        const to = { ArrowRight: (index + 1) % n, ArrowLeft: (index - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
        if (to !== undefined && n) { e.preventDefault(); move(to); }
      }}>
      {cards.map((c, i) => {
        const id = c.card!;
        const p = poseIn(c, slot);
        const h = p.w * RATIO;
        return (
          <button key={id} type="button" data-card={id} tabIndex={i === index ? 0 : -1} aria-label={cardLabel(id)}
            aria-pressed={choosing ? picked.includes(id) : lifted === id}
            style={{ left: p.x - p.w / 2, top: p.y - h / 2, width: p.w, height: h, transform: `rotate(${p.r}deg)`, zIndex: i }}
            onFocus={() => setFocus(i)}
            onClick={(e) => {
              if (skipClick.current) return;
              onTap(id);
              // From the keyboard, go straight to what the card can do.
              if (e.detail === 0 && !choosing) requestAnimationFrame(() => document.querySelector<HTMLElement>('.uses .use')?.focus());
            }}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              press.current = {
                id, pointer: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - p.x, dy: e.clientY - p.y, dragging: false,
              };
            }}
            onPointerMove={(e) => {
              const q = press.current;
              if (!q || q.pointer !== e.pointerId || disabled) return;
              if (!q.dragging) {
                if (Math.hypot(e.clientX - q.x, e.clientY - q.y) < 7) return;
                q.dragging = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                onDragStart();
              }
              onDrag(id, e.clientX - q.dx, e.clientY - q.dy);
            }}
            onPointerUp={(e) => end(e, false)} onPointerCancel={(e) => end(e, true)} />
        );
      })}
    </div>
  );
}
