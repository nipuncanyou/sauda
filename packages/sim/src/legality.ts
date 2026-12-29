/**
 * Independent legality: may this action be applied, and if not, which codes would the documents
 * accept? More than one code is listed only where the documents do not settle the order.
 */
import { GROUP_INFO, type Action, type CardId, type GameState, type RejectCode } from '@sauda/contracts';
import { cardOf, isFull, payFault, rentOf, waits } from './model.js';

const TURN_ACTIONS = new Set<string>(['bank', 'layProperty', 'moveWild', 'moveBuildings', 'build', 'chalo', 'kabza', 'chori', 'adlaBadli', 'vasooli', 'shagun', 'rent', 'extend', 'endTurn']);
const PLAYS = new Set<string>(['bank', 'layProperty', 'build', 'chalo', 'kabza', 'chori', 'adlaBadli', 'vasooli', 'shagun', 'rent']);
type Codes = RejectCode[] | null;

export function judge(s: GameState, a: Action, now: number): Codes {
  if (s.phase === 'over') return ['gameOver'];
  if (a.type === 'timeout') return waits(s).some((w) => w.until <= now) ? null : ['nothingExpired'];
  const me = s.players[a.seat];
  if (a.type === 'connection') {
    if (!me) return ['illegalTarget', 'noChange', 'notAwaitingYou', 'notYourTurn'];
    return me.connected === a.connected ? ['noChange'] : null;
  }
  if (!me) return ['notYourTurn', 'notAwaitingYou', 'illegalTarget', 'wrongPhase'];

  if (a.type === 'nahi' || a.type === 'accept') {
    if (!s.pending) return ['notAwaitingYou', 'wrongPhase'];
    const source = s.pending.source;
    const t = a.seat === source ? s.pending.targets.find((x) => x.seat === a.against) : s.pending.targets.find((x) => x.seat === a.seat);
    if (!t || t.status !== (a.seat === source ? 'countered' : 'deciding') || (a.seat !== source && a.against !== source)) return ['notAwaitingYou', 'wrongPhase', 'illegalTarget'];
    if (a.type === 'accept') return null;
    if (!me.hand.includes(a.card)) return ['cardNotInHand'];
    const c = cardOf(a.card);
    return c.kind === 'action' && c.action === 'nahi' ? null : ['wrongCard'];
  }
  if (a.type === 'pay') {
    const t = s.pending?.targets.find((x) => x.seat === a.seat);
    if (t?.status !== 'paying') return ['notAwaitingYou', 'wrongPhase'];
    const f = payFault(me, a.cards, t.due, s.config);
    switch (f) {
      case null: return null;
      case 'duplicate': return ['duplicateCard'];
      case 'notPayable': return ['cardNotYours', 'duplicateCard'];
      case 'anyWild': return ['cardHasNoValue', 'cardNotYours'];
      // Several faults at once: the documents give no order inside the payment.
      default: return ['hotelNeedsHouse', 'underpay', 'overpay'];
    }
  }

  if (a.seat !== s.turn.seat) return ['notYourTurn'];
  if (a.type === 'draw') return s.phase === 'awaitDraw' ? null : ['wrongPhase'];
  if (a.type === 'discard') {
    if (s.phase !== 'discard') return ['wrongPhase'];
    const codes: RejectCode[] = [];
    if (new Set(a.cards).size !== a.cards.length) codes.push('duplicateCard');
    if (a.cards.some((c) => !me.hand.includes(c))) codes.push('cardNotInHand');
    if (a.cards.length !== me.hand.length - s.config.handLimit) codes.push('wrongDiscardCount');
    return codes.length ? codes : null;
  }
  if (TURN_ACTIONS.has(a.type) && s.phase !== 'action') return ['wrongPhase'];
  if (a.type === 'endTurn') return null;
  if (a.type === 'extend') return s.turn.extensionsUsed < s.config.extensions ? null : ['noExtensionsLeft'];

  if (a.type === 'moveWild') {
    const from = me.sets.find((x) => x.cards.includes(a.card));
    if (!from) return ['cardNotYours', 'wrongCard'];
    const c = cardOf(a.card);
    if (c.kind !== 'wild') return ['wrongCard'];
    if (!c.groups.includes(a.group)) return ['illegalGroup'];
    return from.group === a.group ? ['noChange'] : null;
  }
  if (a.type === 'moveBuildings') {
    const from = me.sets.find((x) => x.id === a.fromSet);
    const to = me.sets.find((x) => x.id === a.toSet);
    if (!from || !to) return ['setNotFound', 'cannotBuildHere'];
    if (from === to) return ['noChange', 'cannotBuildHere'];
    const codes: RejectCode[] = [];
    if (!from.house && !from.hotel) codes.push('noChange', 'cannotBuildHere', 'setNotFound');
    if (!isFull(to)) codes.push('setIncomplete');
    if (!GROUP_INFO[to.group].buildable || to.house || to.hotel) codes.push('cannotBuildHere');
    return codes.length ? codes : null;
  }

  const spent = a.type === 'rent' ? 1 + a.doubles.length : 1;
  if (PLAYS.has(a.type) && s.turn.playsUsed + spent > s.config.playsPerTurn) return ['noPlaysLeft'];
  if (!me.hand.includes(a.card)) return ['cardNotInHand'];
  const c = cardOf(a.card);
  if (a.type === 'bank') return c.kind === 'property' || c.kind === 'wild' ? ['notBankable'] : null;
  if (a.type === 'layProperty') {
    if (c.kind === 'property') return c.group === a.group ? null : ['illegalGroup'];
    if (c.kind === 'wild') return c.groups.includes(a.group) ? null : ['illegalGroup'];
    return ['wrongCard'];
  }
  if (a.type === 'build') {
    if (c.kind !== 'action' || (c.action !== 'makan' && c.action !== 'hotel')) return ['wrongCard'];
    const set = me.sets.find((x) => x.id === a.setId);
    if (!set) return ['setNotFound'];
    const codes: RejectCode[] = [];
    if (!GROUP_INFO[set.group].buildable) codes.push('cannotBuildHere');
    if (!isFull(set)) codes.push('setIncomplete');
    if (c.action === 'makan' ? set.house : set.hotel) codes.push('cannotBuildHere');
    if (c.action === 'hotel' && !set.house) codes.push('hotelNeedsHouse');
    return codes.length ? codes : null;
  }
  const cards: RejectCode[] = [];
  if (a.type === 'rent') {
    if (c.kind !== 'rent') cards.push('wrongCard');
    if (new Set(a.doubles).size !== a.doubles.length) cards.push('duplicateCard');
    for (const d of a.doubles) {
      if (!me.hand.includes(d)) { cards.push('cardNotInHand'); continue; }
      const x = cardOf(d);
      if (x.kind !== 'action' || x.action !== 'doGuna') cards.push('wrongCard');
      if (d === a.card) cards.push('duplicateCard');
    }
    if (c.kind === 'rent') {
      if (!c.groups.includes(a.group)) cards.push('illegalGroup');
      else if (rentOf(me.sets, a.group) === 0) cards.push('noPropertyInGroup');
      if (c.any ? a.target === null || a.target === a.seat || !s.players[a.target] : a.target !== null) cards.push('illegalTarget');
    }
    return cards.length ? cards : null;
  }
  if (c.kind !== 'action' || c.action !== a.type) return ['wrongCard'];
  if (a.type === 'chalo' || a.type === 'shagun') return null;
  const them = a.target === a.seat ? undefined : s.players[a.target];
  if (!them && a.type !== 'adlaBadli') return ['illegalTarget'];
  if (a.type === 'vasooli') return null;
  if (a.type === 'kabza') {
    if (!them) return ['illegalTarget'];
    const set = them.sets.find((x) => x.id === a.setId);
    return !set ? ['setNotFound'] : isFull(set) ? null : ['setIncomplete'];
  }
  const codes: RejectCode[] = [];
  const inLoose = (sets: typeof me.sets, id: CardId, missing: RejectCode[]): void => {
    const set = sets.find((x) => x.cards.includes(id));
    if (!set) codes.push(...missing);
    else if (isFull(set)) codes.push('setComplete');
  };
  // The card you give is a card too, so it may be judged before the target.
  if (!them) codes.push('illegalTarget');
  else inLoose(them.sets, a.take, ['illegalTarget', 'cardNotYours', 'setNotFound', 'wrongCard']);
  if (a.type === 'adlaBadli') inLoose(me.sets, a.give, ['cardNotYours', 'illegalTarget', 'setNotFound', 'wrongCard']);
  return codes.length ? codes : null;
}
