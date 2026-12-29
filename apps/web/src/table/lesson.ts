import { DECK, type CardId, type GameState, type Group, type PlayerAction, type SetState, type StateView } from '@sauda/contracts';
import { decide, Dice, legalActions } from '@sauda/rules';

/**
 * The tutorial's table: the real rules, but the cards are laid out in advance and the other player follows a script.
 * You start with two complete sets and 16 crore, so three turns are enough to see everything once and win.
 */

const set = (id: number, group: Group, cards: CardId[]): SetState => ({ id: `s${id}`, group, cards, house: null, hotel: null });

export function dealLesson(s: GameState, you: number): GameState {
  const me = s.players[you]!;
  const other = s.players[1 - you]!;
  me.hand = ['prop-mum-01', 'cash-03-01', 'rent-hara-gehra-01', 'act-nahi-01'];
  me.bank = ['cash-10-01', 'cash-05-02', 'cash-01-03']; // 3 banked, 3 of rent, 2 paid: 20 at the end
  me.sets = [set(1, 'mitti', ['prop-kan-01', 'prop-pat-01']), set(2, 'aasman', ['prop-deh-01', 'prop-bhu-01', 'prop-guw-01'])];
  other.hand = ['act-shagun-01', 'act-kabza-01', 'cash-04-01'];
  other.bank = ['cash-01-01', 'cash-02-01'];
  other.sets = [set(3, 'peela', ['prop-kol-01'])];
  const next = ['prop-jai-01', 'act-chalo-01', 'cash-05-01', 'act-chalo-02', 'prop-del-01', 'cash-01-02'];
  const used = new Set([...next, ...[me, other].flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((x) => x.cards)])]);
  s.drawPile = [...next, ...DECK.map((c) => c.id).filter((id) => !used.has(id))];
  s.nextSetId = 4;
  return s;
}

const dice = new Dice(5);
/** What the other player does: asks everyone for 2, tries to steal a set, and ends the turn. */
export function lessonBot(s: GameState, seat: number): PlayerAction | null {
  const legal = legalActions(s, seat);
  if (s.pending) return legal.find((a) => a.type === 'accept') ?? decide(s, seat, dice);
  if (s.phase !== 'action' || !legal.length) return decide(s, seat, dice);
  return legal.find((a) => a.type === 'shagun') ?? legal.find((a) => a.type === 'kabza' && s.players[a.target]!.sets.find((x) => x.id === a.setId)!.group === 'aasman') ?? legal.find((a) => a.type === 'endTurn')!;
}

export type Lesson = 'watch' | 'draw' | 'property' | 'money' | 'rent' | 'end' | 'letGo' | 'pay' | 'sayNo' | 'drawAgain' | 'win' | 'over';
/** Which part of the lesson the table is at. */
export function lessonAt(v: StateView): Lesson {
  if (v.phase === 'over') return 'over';
  const me = v.pending?.targets.find((t) => t.seat === v.you);
  if (me?.status === 'deciding') return v.pending!.effect.type === 'charge' ? 'letGo' : 'sayNo';
  if (me?.status === 'paying') return 'pay';
  if (v.pending || v.turn.seat !== v.you) return 'watch';
  if (v.phase === 'awaitDraw') return v.turn.number === 1 ? 'draw' : 'drawAgain';
  if (v.turn.number > 1) return 'win';
  return (['property', 'money', 'rent', 'end'] as const)[v.turn.playsUsed] ?? 'end';
}
export const LESSON_CARD: Partial<Record<Lesson, CardId>> = { property: 'prop-mum-01', money: 'cash-03-01', rent: 'rent-hara-gehra-01', win: 'prop-del-01' };

/** Only the move being taught is taken, so nobody can wander off the path. */
export function lessonAllows(v: StateView, a: PlayerAction): boolean {
  const at = lessonAt(v);
  switch (at) {
    case 'draw': case 'drawAgain': return a.type === 'draw';
    case 'property': case 'win': return a.type === 'layProperty' && a.card === LESSON_CARD[at];
    case 'money': return a.type === 'bank' && a.card === LESSON_CARD.money;
    case 'rent': return a.type === 'rent';
    case 'end': return a.type === 'endTurn';
    case 'letGo': return a.type === 'accept';
    case 'sayNo': return a.type === 'nahi';
    case 'pay': return a.type === 'pay' && a.cards.length === 1 && a.cards[0] === 'cash-02-01';
    default: return false;
  }
}
