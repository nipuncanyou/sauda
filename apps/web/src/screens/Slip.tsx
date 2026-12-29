import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { card, GROUP_INFO, type CardId, type Group, type PlayerAction, type StateView } from '@sauda/contracts';
import { stateFromView, suggestPayment } from '@sauda/rules';
import { CardFace } from '../render/CardFace.js';
import { GroupIcon } from '../render/GroupIcon.js';
import { RATIO } from '../scene/poses.js';
import type { Layout } from '../scene/layout.js';
import { chargeOf, confirmLine, refusal, usesFor, type Facet, type Flow, type Step, type Use } from '../game/flow.js';
import { lessMotion, useSettings } from '../game/settings.js';
import { follow, play, putDown, setGame, toggle, useGame } from '../game/store.js';
import { askOf, cardLabel, cardsWord, colour, crore, list, titleOf, WHY } from '../game/words.js';

interface Props { view: StateView; legal: PlayerAction[]; step: Step | null; layout: Layout; answering: boolean; paying: boolean; discarding: boolean }

/** The one piece of paper where questions are asked, in whole sentences. */
export function Slip(p: Props) {
  const lifted = useGame((s) => s.lifted);
  const flow = useGame((s) => s.flow);
  if (p.view.phase === 'over') return null;
  if (p.answering) return <Asked {...p} />;
  if (p.paying) return <Pay {...p} />;
  if (p.discarding) return <Discard {...p} />;
  if (flow && p.step && (p.step.kind === 'ask' || p.step.kind === 'confirm')) return <Question {...p} flow={flow} step={p.step} />;
  if (lifted) return <Reading {...p} id={lifted} />;
  return null;
}

/** A tap meant for what was there a moment ago must not press what has just come up. */
const TOO_SOON = 350;

function Paper({ box, label, children, name, focus = true }: { box: Layout['slip']; label: string; children: ReactNode; name: string; focus?: boolean }) {
  const less = lessMotion(useSettings());
  const ref = useRef<HTMLElement>(null);
  const opened = useRef(0);
  // The keyboard goes to the question; Escape puts it away where that is allowed.
  useLayoutEffect(() => { opened.current = performance.now(); if (focus) ref.current?.focus({ preventScroll: true }); }, [name, label, focus]);
  return (
    <motion.section ref={ref} key={name} tabIndex={-1} className={`slip ${name}`} role="dialog" aria-label={label}
      onClickCapture={(e) => { if (e.detail > 0 && performance.now() - opened.current < TOO_SOON) e.stopPropagation(); }}
      style={{ left: box.x, width: box.width, bottom: box.bottom, maxHeight: box.maxHeight }}
      initial={less ? { opacity: 0 } : { y: 26, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      transition={less ? { duration: 0.12 } : { type: 'spring', stiffness: 420, damping: 36, opacity: { duration: 0.08 } }}>
      {children}
    </motion.section>
  );
}

/* ---- reading a card: one big card, two equal choices ------------------- */

function UseButton({ use, name }: { use: Use; name: string }) {
  return (
    <button type="button" className={`use ${name}`} aria-disabled={!use.flow} onClick={() => use.flow && follow(use.flow)}>
      <b>{use.label}</b><span>{use.line}</span>
    </button>
  );
}

function Reading({ view, legal, layout, id }: Props & { id: CardId }) {
  const text = useSettings((s) => s.text);
  const uses = useMemo(() => usesFor(id, legal, view), [id, legal, view]);
  const box = layout.readSlip;
  const wide = box.width >= 600;
  const room = (box.maxHeight - (wide ? 48 : 236 * text)) / RATIO;
  const width = Math.max(170, Math.min(room, wide ? 300 : box.width - 36, 310));
  return (
    <Paper box={box} label={cardLabel(id)} name="reading" focus={false}>
      <div className="reading-card" style={{ width }}><CardFace card={id} size="full" /></div>
      <div className="uses">
        <UseButton use={uses.play} name="play" />
        <UseButton use={uses.bank} name="bank-it" />
        <button type="button" className="cancel" onClick={putDown}>Cancel</button>
      </div>
    </Paper>
  );
}

/* ---- one question at a time -------------------------------------------- */

function Question({ view, layout, flow, step }: Props & { flow: Flow; step: Extract<Step, { kind: 'ask' }> | Extract<Step, { kind: 'confirm' }> }) {
  const cancel = <button type="button" className="cancel" onClick={() => back(flow)}>{flow.asked.length ? 'Go back' : 'Cancel'}</button>;
  if (step.kind === 'confirm') {
    const { line, yes } = confirmLine(step.action, view);
    const a = step.action;
    const shown = a.type === 'chori' ? [a.take] : a.type === 'adlaBadli' ? [a.give, a.take]
      : a.type === 'kabza' ? view.players[a.target]!.sets.find((s) => s.id === a.setId)!.cards : 'card' in a && a.card ? [a.card, ...(a.type === 'rent' ? a.doubles : [])] : [];
    return (
      <Paper box={layout.slip} label={line} name="confirm">
        {shown.length === 1
          ? <div className="asked-body"><div className="asked-card"><Small id={shown[0]!} view={view} /></div><p className="line">{line}</p></div>
          : <><div className="confirm-cards">{shown.map((id) => <Small key={id} id={id} view={view} />)}</div><p className="line">{line}</p></>}
        <div className="answers">
          <button type="button" className="main" onClick={() => play(step.action)}>{yes}</button>
          {cancel}
        </div>
      </Paper>
    );
  }
  const pick = (v: string) => follow({ ...flow, picks: { ...flow.picks, [step.facet]: v }, asked: [...flow.asked, step.facet] });
  const title = questionOf(step.facet, flow, view);
  return (
    <Paper box={layout.slip} label={title} name="question">
      <p className="line">{title}</p>
      <Options {...{ view, flow, facet: step.facet, values: step.values, pick }} />
      <div className="answers">{cancel}</div>
    </Paper>
  );
}
function back(flow: Flow) {
  const last = flow.asked.at(-1);
  if (!last) return putDown();
  const picks = { ...flow.picks };
  delete picks[last];
  setGame({ flow: { ...flow, picks, asked: flow.asked.slice(0, -1) } });
}

/** With one colour to choose from, the question of colour was never asked. */
const rentGroup = (flow: Flow, view: StateView): Group => (flow.picks.group as Group | undefined)
  ?? view.players[view.you]!.sets.find((s) => { const c = card(flow.card!); return s.cards.length > 0 && c.kind === 'rent' && c.groups.includes(s.group); })!.group;

function questionOf(facet: Facet, flow: Flow, view: StateView): string {
  const from = flow.picks.target === undefined ? null : view.players[Number(flow.picks.target)]!.name;
  switch (facet) {
    case 'group': return flow.type === 'rent' ? 'Which colour do you want rent for?' : flow.type === 'moveWild' ? 'Which colour should it count as now?' : 'Which set do you want to put it in?';
    case 'target': return flow.type === 'rent' || flow.type === 'vasooli' ? 'Who should pay you?' : flow.type === 'adlaBadli' ? 'Who do you want to swap with?' : 'Who do you want to take from?';
    case 'take': return `Which property do you want to take${from ? ` from ${from}` : ''}?`;
    case 'give': return 'Which of your properties do you want to give away?';
    case 'setId': return flow.type === 'kabza' ? 'Which complete set do you want to take?' : 'Which set do you want to build on?';
    case 'toSet': return 'Which set should the house go to?';
    case 'doubles': { const n = chargeOf(view, rentGroup(flow, view), 0); return `Double the rent? ${crore(n)} becomes ${n * 2}.`; }
  }
}

const placeOf = (id: CardId, view: StateView) => view.players.flatMap((p) => p.sets).find((s) => s.cards.includes(id));

function Options({ view, flow, facet, values, pick }: { view: StateView; flow: Flow; facet: Facet; values: string[]; pick: (v: string) => void }) {
  if (facet === 'take' || facet === 'give') {
    return <div className="cards-row">{values.map((id) => { const s = placeOf(id, view); return (
      <button key={id} type="button" className="card-button" aria-label={cardLabel(id)} onClick={() => pick(id)}><Small id={id} view={view} />{s && <small>{colour(s.group)}, {s.cards.length} of {GROUP_INFO[s.group].size}</small>}</button>
    ); })}</div>;
  }
  if (facet === 'target') {
    return (
      <div className="options">{values.map((v) => {
        const p = view.players[Number(v)]!;
        const bank = p.bank.length === p.bankCount && !view.config.closedBanks ? `${crore(p.bank.reduce((n, id) => n + card(id).value, 0))} in the bank` : `${cardsWord(p.bankCount)} in the bank`;
        return <button key={v} type="button" onClick={() => pick(v)}><span><b>{p.name}</b><small>{bank}, {cardsWord(p.sets.reduce((n, s) => n + s.cards.length, 0))} on the table</small></span></button>;
      })}</div>
    );
  }
  if (facet === 'doubles') {
    const g = rentGroup(flow, view);
    return <div className="options">{values.map((v) => <button key={v} type="button" onClick={() => pick(v)}><span><b>{v === '0' ? 'No' : v === '1' ? 'Yes, double it' : 'Yes, double it twice'}</b><small>Ask for {crore(chargeOf(view, g, Number(v)))}</small></span></button>)}</div>;
  }
  const mine = view.players[view.you]!.sets;
  const setOf = (v: string) => (facet === 'group' ? mine.filter((s) => s.group === v).sort((a, b) => a.cards.length - b.cards.length)[0] : view.players.flatMap((p) => p.sets).find((s) => s.id === v));
  const each = view.players.length > 2 && card(flow.card ?? 'cash-01-01').kind === 'rent' && !(card(flow.card!) as { any?: boolean }).any ? ' each' : '';
  return (
    <div className={`options ${values.length > 5 ? 'many' : ''}`}>{values.map((v) => {
      const s = setOf(v);
      const g = s?.group ?? (v as Group);
      const { size } = GROUP_INFO[g];
      const note = flow.type === 'rent' ? `${crore(chargeOf(view, g, 0))}${each}` : flow.type === 'layProperty' || flow.type === 'moveWild' ? `You have ${s && s.cards.length < size ? s.cards.length : 0} of ${size}` : `${s!.cards.length} of ${size}`;
      return <button key={v} type="button" onClick={() => pick(v)}><GroupIcon group={g} /><span><b>{colour(g)}</b><small>{note}</small></span></button>;
    })}</div>
  );
}

function Small({ id, view }: { id: CardId; view: StateView }) {
  return <CardFace card={id} size="small" as={placeOf(id, view)?.group} />;
}

/* ---- being asked -------------------------------------------------------- */

/** The same words and the same two buttons for everyone, whatever they hold. */
function Asked({ view, legal, layout }: Props) {
  const p = view.pending!;
  const accept = legal.find((a) => a.type === 'accept')!;
  const against = accept.type === 'accept' ? accept.against : 0;
  const nahi = legal.find((a) => a.type === 'nahi' && a.against === against);
  const answered = p.source === view.you;
  const t = p.targets.find((x) => x.seat === (answered ? against : view.you))!;
  const charge = p.effect.type === 'charge';
  const other = view.players[answered ? against : p.source]!.name;
  const line = answered ? `${other} said no to your card.` : t.nahis > 0 ? `${other} said no to your no. ${askOf(p, view)}` : askOf(p, view);
  const nothing = answered ? `If you do nothing, your card does nothing to ${other}.` : charge ? 'If you do nothing, you will have to pay.' : 'If you do nothing, it happens.';
  return (
    <Paper box={layout.slip} label={line} name="asked">
      <Fuse deadline={t.deadline} total={view.config.nahiSeconds} />
      <div className="asked-body">
        <div className="asked-card"><CardFace card={p.cards[0]!} size="small" /></div>
        <div><p className="line">{line}</p><p className="sub">{nothing}</p></div>
      </div>
      <div className="answers">
        <button type="button" className="nahi" disabled={!nahi} onClick={() => nahi && play(nahi)}><b>{answered ? 'Say no back' : 'Say no'}</b><small>{nahi ? 'Uses your \u201cSay no\u201d card' : 'You have no \u201cSay no\u201d card'}</small></button>
        <button type="button" className="accept" onClick={() => play(accept)}><b>{answered ? 'Let it go' : charge ? `Pay ${crore(t.due)}` : 'Let it happen'}</b>{!answered && charge && <small>Next you choose the cards</small>}</button>
      </div>
    </Paper>
  );
}

/** Time left, as a line that burns down. The moment itself is on the table's clock. */
function Fuse({ deadline, total }: { deadline: number | null; total: number }) {
  const table = useGame((s) => s.table)!;
  const ref = useRef<HTMLElement>(null);
  const [left, setLeft] = useState(total);
  useLayoutEffect(() => {
    if (deadline === null) return;
    const ms = Math.max(0, deadline - table.now());
    const a = ref.current!.animate([{ transform: `scaleX(${Math.min(1, ms / total / 1000)})` }, { transform: 'scaleX(0)' }], { duration: ms, fill: 'forwards' });
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - table.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => { a.cancel(); clearInterval(t); };
  }, [deadline, total, table]);
  if (deadline === null) return null;
  return <div className="fuse"><i ref={ref} /><span role="timer">{left} {left === 1 ? 'second' : 'seconds'}</span></div>;
}

/* ---- paying -------------------------------------------------------------- */

function Pay({ view, layout }: Props) {
  const picked = useGame((s) => s.picked);
  const p = view.pending!;
  const t = p.targets.find((x) => x.seat === view.you)!;
  const me = view.players[view.you]!;
  const to = view.players[p.source]!.name;
  const total = picked.reduce((n, id) => n + card(id).value, 0);
  const suggestion = useMemo(() => suggestPayment(stateFromView(view), view.you), [view]);
  const action: PlayerAction = { type: 'pay', seat: view.you, cards: picked };
  const why = picked.length ? refusal(view, action) : 'underpay';
  // Worth nothing, so never on offer (rulings R3).
  const cities = me.sets.map((s) => ({ s, ids: s.cards.filter((id) => card(id).value > 0) }));
  const breaks = me.sets.filter((s) => s.cards.length === GROUP_INFO[s.group].size && s.cards.some((id) => picked.includes(id)));
  // A plain function, not a component: one made here would be new on every tap, and lose the keyboard's place.
  const item = (id: CardId, also: CardId[] = []) => (
    <button key={id} type="button" className="card-button" aria-pressed={picked.includes(id)} aria-label={cardLabel(id)} data-pay={id} onClick={() => toggle(id, also)}><Small id={id} view={view} /><small>{crore(card(id).value)}</small></button>
  );
  return (
    <Paper box={layout.paySlip} label={`Pay ${to} ${crore(t.due)}`} name="pay">
      <Fuse deadline={t.deadline} total={view.config.paySeconds} />
      <p className="line">You owe {to} {crore(t.due)}. Tap the cards you want to pay with.</p>
      <p className="running" aria-live="polite">You chose <b>{total}</b> of {crore(t.due)}{total > t.due ? `. That is ${total - t.due} too much, and no change is given` : ''}.</p>
      <div className="pay-cards">
        {me.bank.length > 0 && <div><h3>Your bank</h3><div className="cards-row">{me.bank.toSorted((a, b) => card(a).value - card(b).value).map((id) => item(id))}</div></div>}
        {cities.some((x) => x.ids.length) && (
          <div><h3>Your properties</h3><div className="cards-row">{cities.flatMap(({ s, ids }) => [
            ...ids.map((id) => item(id)),
            // A house cannot leave its hotel standing.
            ...(s.house ? [item(s.house, s.hotel ? [s.hotel] : [])] : []),
            ...(s.hotel ? [item(s.hotel)] : []),
          ])}</div></div>
        )}
      </div>
      {breaks.length > 0 && <p className="sub warn">Your {list(breaks.map((s) => colour(s.group)))} set will no longer be complete.</p>}
      <div className="answers">
        <button type="button" className="main" disabled={why !== null} onClick={() => play(action)}>{why && why !== 'underpay' ? WHY[why] : `Pay ${crore(why === null ? total : t.due)}`}</button>
        {suggestion && <button type="button" className="accept" onClick={() => setGame({ picked: suggestion })}>Choose for me</button>}
      </div>
      <p className="sub">If time runs out, the table pays for you.</p>
    </Paper>
  );
}

/* ---- too many cards ------------------------------------------------------ */

function Discard({ view, layout }: Props) {
  const picked = useGame((s) => s.picked);
  const extra = view.hand.length - view.config.handLimit;
  const left = extra - picked.length;
  return (
    <Paper box={layout.slip} label="You have too many cards" name="discard">
      <p className="line">{left > 0 ? `You have ${view.hand.length} cards and can keep ${view.config.handLimit}. Tap ${cardsWord(left)} ${left < extra ? 'more ' : ''}to throw away.` : `Throw away ${list(picked.map((id) => titleOf(card(id))))}?`}</p>
      <div className="answers">
        <button type="button" className="main" disabled={left !== 0} onClick={() => play({ type: 'discard', seat: view.you, cards: picked })}>Throw {extra === 1 ? 'it' : 'them'} away</button>
      </div>
    </Paper>
  );
}

/** Escape backs out of whatever can be backed out of. */
export function useEscape() {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useGame.getState();
      if (s.sheet) return setGame({ sheet: null });
      if (s.flow?.asked.length) return back(s.flow);
      putDown();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
}
