/** The referee is only worth something if it notices. Each case breaks one correct step in one way. */
import { applyAction, createGame, legalActions } from '@sauda/rules';
import { DEFAULT_RULES, type Action, type GameEvent, type GameState } from '@sauda/contracts';
import { describe, expect, test } from 'vitest';
import { payables, sum, waits } from '../src/model.js';
import { decide } from '../src/policies.js';
import { checkStep } from '../src/referee.js';
import { Rng } from '../src/rng.js';

interface Step { prev: GameState; action: Action; now: number; next: GameState; events: GameEvent[] }
const steps: Step[] = [];
for (let g = 0; g < 25; g++) {
  const rng = new Rng(`teeth${g}`);
  let now = 0;
  let s = createGame({ seed: `teeth${g}`, players: [0, 1, 2, 3].map((i) => ({ id: `p${i}`, name: `P${i}` })), config: DEFAULT_RULES, now });
  while (s.phase !== 'over' && s.turn.number < 60) {
    now += 100;
    const late = rng.chance(0.03);
    if (late) now = Math.max(now, ...waits(s).map((w) => w.until));
    const action: Action = late ? { type: 'timeout' } : decide(rng.pick(['random', 'charger', 'builder'] as const), s, rng.pick(waits(s)).seat, rng, legalActions);
    const r = applyAction(s, action, { now });
    if (!r.ok) throw new Error(r.code);
    steps.push({ prev: s, action, now, next: r.state, events: r.events });
    s = r.state;
  }
}

const event = <T extends GameEvent['type']>(x: Step, t: T) => x.events.find((e): e is Extract<GameEvent, { type: T }> => e.type === t);
/** Each breaks `next` and `events` in place and says whether it applied. */
const faults: Record<string, (x: Step) => boolean> = {
  'a card vanishes': (x) => x.next.drawPile.pop() !== undefined,
  'a card is copied': (x) => { const c = x.next.drawPile[0]; if (c) x.next.discard.push(c); return Boolean(c); },
  'two draw-pile cards change places': (x) => { const d = x.next.drawPile; if (d.length < 2 || event(x, 'reshuffled')) return false; [d[0], d[1]] = [d[1]!, d[0]!]; return true; },
  'version stands still': (x) => { x.next.version--; return true; },
  'a seq is skipped': (x) => { const e = x.events.at(-1); if (e) e.seq++; return Boolean(e); },
  'a play is not counted': (x) => { if (!event(x, 'banked') && !event(x, 'laidProperty')) return false; x.next.turn.playsUsed--; return true; },
  'nahi costs a play': (x) => { if (!event(x, 'nahi') || x.next.turn.playsUsed > 2) return false; x.next.turn.playsUsed++; return true; },
  'rent is one too high': (x) => { const e = x.next.pending?.effect; if (x.action.type !== 'rent' || e?.type !== 'charge') return false; e.amount++; for (const c of x.events) if (c.type === 'charged') c.amount++; return true; },
  'paid money goes to the discard pile': (x) => {
    const p = event(x, 'paid'); const c = p?.cards.find((k) => k.startsWith('cash')); if (!p || !c) return false;
    const b = x.next.players[p.to]!.bank; if (!b.includes(c)) return false;
    b.splice(b.indexOf(c), 1); x.next.discard.push(c); return true;
  },
  'a debtor is let off with too little': (x) => {
    const p = event(x, 'paid'); if (!p || p.cards.length < 1 || x.next.phase === 'over') return false;
    const c = p.cards.find((k) => x.next.players[p.to]!.bank.includes(k)); if (!c || p.total - sum([c]) >= p.due) return false;
    const b = x.next.players[p.to]!.bank; b.splice(b.indexOf(c), 1); x.next.players[p.seat]!.bank.push(c);
    p.cards.splice(p.cards.indexOf(c), 1); p.total -= sum([c]);
    return payables(x.next.players[p.seat]!).length > 0;
  },
  'the wrong seat wins': (x) => { if (x.next.winner === null) return false; x.next.winner = (x.next.winner + 1) % 4; return true; },
  'a win is missed': (x) => { if (x.next.phase !== 'over') return false; x.next.phase = 'action'; x.next.winner = null; return true; },
  'a set is split for no reason': (x) => {
    for (const p of x.next.players) { const s = p.sets.find((k) => k.cards.length === 2); if (s) { p.sets.push({ ...s, id: `s${x.next.nextSetId++}`, cards: [s.cards.pop()!], house: null, hotel: null }); return true; } }
    return false;
  },
  'a wild changes group when stolen': (x) => {
    const e = event(x, 'stole'); if (!e?.card.startsWith('wild-any')) return false;
    const p = x.next.players[e.seat]!; const s = p.sets.find((k) => k.cards.includes(e.card))!;
    if (s.cards.length > 1) return false; s.group = s.group === 'hara' ? 'laal' : 'hara'; return true;
  },
  'a turn ends with eight cards': (x) => { if (!event(x, 'discarded')) return false; const c = x.next.discard.pop()!; x.next.players[x.prev.turn.seat]!.hand.push(c); return true; },
  'the clock is not stopped': (x) => { if (x.prev.pending || !x.next.pending) return false; x.next.turn.deadline = x.prev.turn.deadline; return true; },
  'the nahi window is short': (x) => { const t = x.next.pending?.targets.find((k) => k.status === 'deciding'); if (!t) return false; t.deadline!--; return true; },
  'a seat is skipped': (x) => { if (!event(x, 'turnStarted') || x.next.phase === 'over') return false; x.next.turn.seat = (x.next.turn.seat + 1) % 4; return true; },
};

describe('the referee notices', () => {
  test('nothing wrong in untouched games', () => {
    for (const x of steps) expect(checkStep(x.prev, x.action, x.now, x.next, x.events)).toEqual([]);
  });
  for (const [name, fault] of Object.entries(faults)) {
    test(name, () => {
      let tried = 0;
      for (const x of steps) {
        if (tried >= 40) break;
        const c = structuredClone({ next: x.next, events: x.events });
        const y: Step = { ...x, ...c };
        if (!fault(y)) continue;
        // Keep the log and the returned events telling the same story, so only the fault can be noticed.
        y.next.log = [...y.next.log.slice(0, y.next.log.length - y.events.length), ...y.events];
        tried++;
        expect(checkStep(y.prev, y.action, y.now, y.next, y.events), JSON.stringify(y.action)).not.toEqual([]);
      }
      expect(tried).toBeGreaterThan(0);
    });
  }
});
