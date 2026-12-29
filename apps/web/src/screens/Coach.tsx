import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { StateView } from '@sauda/contracts';
import { endLesson, practise, useGame } from '../game/store.js';
import { savedName } from '../game/settings.js';
import { Ending } from './Ending.js';
import { lessonAt, LESSON_CARD, type Lesson } from '../table/lesson.js';

interface Tip { text: string; /** The real thing to press. Everything else waits. */ target: string | null; next?: boolean }

const START: Tip[] = [
  { text: 'To win you need two things: 3 complete sets of property and 20 crore in your bank. These are your sets. You already have 2.', target: '.my-sets', next: true },
  { text: 'This is your bank. You have 16 crore, so you are close.', target: '.bank', next: true },
  { text: 'These are the cards in your hand. Only you can see them.', target: '.hand button', next: true },
];
const SAY: Record<Exclude<Lesson, 'over'>, string> = {
  draw: 'Every turn starts the same way: you take 2 cards.',
  property: 'Now you can play up to 3 cards. Mumbai is a property card. Tap it.',
  money: 'Mumbai is on the table: 1 of the 2 Dark blue cards. Next, tap your 3 crore card.',
  rent: 'You have 19 crore now. Other players can make you richer. Tap the Rent card.',
  end: 'Meher paid you 3 crore and it is in your bank. You have played 3 cards, so tap End turn.',
  watch: 'Now it is Meher\u2019s turn. The middle of the table tells you what happens.',
  letGo: 'Meher wants 2 crore. You have a Say no card, but save it for something bigger. Tap Pay 2 crore.',
  pay: 'Tap the card you want to pay with. Your 2 crore card is exactly right.',
  sayNo: 'Meher wants to steal a whole set. This is what Say no is for. Use it.',
  drawAgain: 'Meher\u2019s card did nothing. Your set is safe. It is your turn again, so take 2 cards again.',
  win: 'You took New Delhi. You have your 20 crore, and with Mumbai it completes your Dark blue set. Tap it.',
};
const OPEN: Partial<Record<Lesson, string>> = {
  property: 'Every property card shows its rent. The more of a colour you own, the more you get. Put it on the table.',
  money: 'Money only goes in the bank. Put it there.',
  rent: 'This card makes other players pay you. You own 1 Dark blue card, so its rent is 3 crore. Play it.',
  win: 'Put it on the table. That makes 3 complete sets and 20 crore. You win.',
};

/** One thing at a time, pointing at the real button. */
export function Coach({ view }: { view: StateView }) {
  const g = useGame();
  const [read, setRead] = useState(0);
  const at = lessonAt(view);
  const busy = !!(g.queue.current || g.queue.waiting.length);
  const tip = ((): Tip | null => {
    if (at === 'over') return null;
    if (at === 'draw' && read < START.length) return START[read]!;
    const mine = at !== 'watch';
    if (g.sent || (mine && busy) || (at === 'watch' && view.turn.seat === view.you)) return { text: 'Watch the middle of the table.', target: null };
    const id = LESSON_CARD[at];
    if (id) {
      if (g.flow) return { text: 'It tells you exactly what will happen. Say yes.', target: '.slip .main' };
      if (g.lifted === id) return { text: OPEN[at]!, target: at === 'money' ? '.use.bank-it' : '.use.play' };
      return { text: SAY[at], target: `[data-card="${id}"]` };
    }
    switch (at) {
      case 'draw': case 'drawAgain': return { text: SAY[at], target: '.actions .take' };
      case 'end': return { text: SAY.end, target: '.actions .end' };
      case 'letGo': return { text: SAY.letGo, target: '.slip .accept' };
      case 'sayNo': return { text: SAY.sayNo, target: '.slip .nahi' };
      case 'pay': return g.picked.length ? { text: 'That is enough. Now pay.', target: '.slip .main' } : { text: SAY.pay, target: '[data-pay="cash-02-01"]' };
      default: return { text: SAY[at], target: null };
    }
  })();
  const box = useBox(tip?.target ?? null);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => { ref.current?.focus({ preventScroll: true }); }, [tip?.text]);
  if (!tip) return null;
  const waits = tip.target !== null;
  const low = box ? box.y + box.height / 2 < innerHeight * 0.5 : false;
  return (
    <>
      {waits && (box ? <Around box={box} open={!tip.next} /> : <div className="shade all" />)}
      <section ref={ref} tabIndex={-1} className={`coach ${low ? 'low' : ''}`} role="dialog" aria-label="Tutorial">
        <p aria-live="polite">{tip.text.replaceAll('Meher', view.players.find((p) => p.seat !== view.you)!.name)}</p>
        <div>
          <button type="button" className="skip" onClick={endLesson}>Skip tutorial</button>
          {tip.next && <button type="button" className="main" onClick={() => setRead(read + 1)}>Next</button>}
        </div>
      </section>
    </>
  );
}

interface Box { x: number; y: number; width: number; height: number }
/** Follows the thing pointed at, which may still be sliding into place. */
function useBox(target: string | null): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    setBox(null);
    if (!target) return;
    let was = '';
    const look = () => {
      // One box round everything that matches: a whole hand is many buttons.
      const all = [...document.querySelectorAll(target)].map((el) => el.getBoundingClientRect());
      const x = Math.min(...all.map((q) => q.left)), y = Math.min(...all.map((q) => q.top));
      const now = all.length ? [x, y, Math.max(...all.map((q) => q.right)) - x, Math.max(...all.map((q) => q.bottom)) - y].map(Math.round) : null;
      if (String(now) === was) return;
      was = String(now);
      setBox(now && { x: now[0]!, y: now[1]!, width: now[2]!, height: now[3]! });
    };
    look();
    const t = setInterval(look, 60);
    return () => clearInterval(t);
  }, [target]);
  return box;
}

/** The rest of the table steps back and cannot be pressed. */
function Around({ box, open }: { box: Box; open: boolean }) {
  const p = 4;
  const [x, y, r, b] = [box.x - p, box.y - p, box.x + box.width + p, box.y + box.height + p];
  const W = innerWidth, H = innerHeight;
  return (
    <>
      <div className="shade" style={{ left: 0, top: 0, width: W, height: Math.max(0, y) }} />
      <div className="shade" style={{ left: 0, top: b, width: W, height: Math.max(0, H - b) }} />
      <div className="shade" style={{ left: 0, top: y, width: Math.max(0, x), height: b - y }} />
      <div className="shade" style={{ left: r, top: y, width: Math.max(0, W - r), height: b - y }} />
      <div className={`point ${open ? '' : 'shut'}`} style={{ left: x, top: y, width: r - x, height: b - y }} />
    </>
  );
}

export function LessonDone() {
  const [ending, setEnding] = useState(true);
  const back = /^\/r\//.test(location.pathname);
  return (
    <main className="result">{ending && <Ending won name="" onDone={() => setEnding(false)} />}<div className="result-in lesson-done">
      <header className="cloth"><h1>You win</h1><p>3 complete sets and 20 crore. That is the whole game.</p></header>
      <ul>
        <li>Take 2 cards at the start of your turn.</li>
        <li>Play up to 3 cards: properties on the table, money in the bank, or cards that do something.</li>
        <li>Rent and other cards make players pay you.</li>
        <li>Say no stops a card used against you.</li>
        <li>Tap any card to read what it does. Tap Help at any time.</li>
      </ul>
      <div className="big-answers">
        {back ? <button type="button" className="main" onClick={endLesson}>Back to the table</button>
          : <button type="button" className="main" onClick={() => practise({ name: savedName() || 'You', bots: 2 })}>Play against the computer</button>}
        {!back && <button type="button" onClick={endLesson}>First page</button>}
      </div>
    </div></main>
  );
}
