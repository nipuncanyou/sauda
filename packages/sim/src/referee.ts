/**
 * Independent referee. It reads the events of one step, applies them to its own model of the
 * table, checks each one against the documents, and demands that the result is the engine's state.
 */
import {
  deckOf, GROUP_INFO, MAX_DECKS,
  type Action, type CardId, type GameEvent, type GameState, type Group, type PendingEffect, type SetState, type TargetState,
} from '@sauda/contracts';
import {
  addProperty, autoDiscard, bestPayment, cardOf, effective, forced, fullGroupsOf, isFull, normalise,
  payFault, payables, reachable, rentOf, sum, tiebreak, toModel, waits, type MPlayer, type MSet,
} from './model.js';

const ALL = deckOf(MAX_DECKS);
const INDEX = new Map(ALL.map((c, i) => [c.id, i]));
const seen = new Uint8Array(ALL.length);
/** Which cards this table plays with, worked out from the options and not taken from the engine. */
const inPlay = new Map<string, Uint8Array>();
function dealtIn(cfg: GameState['config']): Uint8Array {
  const key = `${cfg.decks}/${[...cfg.without].sort().join()}`;
  let m = inPlay.get(key);
  if (!m) {
    m = Uint8Array.from(ALL, (c, i) => Number(i < 106 * cfg.decks && !(c.kind === 'action' && cfg.without.includes(c.action))));
    inPlay.set(key, m);
  }
  return m;
}
/** Rulings E: an empty hand draws at least five. */
const drawFor = (cfg: GameState['config'], hand: number): number => (hand === 0 ? Math.max(5, cfg.drawPerTurn) : cfg.drawPerTurn);

/** Every rule that one state must obey on its own. */
export function inspect(s: GameState): string[] {
  const bad: string[] = [];
  seen.fill(0);
  const place = (id: CardId, where: string): void => {
    const i = INDEX.get(id);
    if (i === undefined) bad.push(`cards: unknown ${id} in ${where}`);
    else if (seen[i]!++) bad.push(`cards: ${id} is in two places, second is ${where}`);
  };
  for (const id of s.drawPile) place(id, 'draw pile');
  for (const id of s.discard) place(id, 'discard');
  const ids = new Set<string>();
  s.players.forEach((p, seat) => {
    if (p.seat !== seat) bad.push(`seats: player ${seat} says seat ${p.seat}`);
    for (const id of p.hand) place(id, `hand ${seat}`);
    for (const id of p.bank) {
      place(id, `bank ${seat}`);
      const k = cardOf(id).kind;
      if (k === 'property' || k === 'wild') bad.push(`bank: ${id} may not be banked (seat ${seat})`);
    }
    const part = new Map<Group, number>();
    for (const set of p.sets) {
      const info = GROUP_INFO[set.group];
      if (ids.has(set.id)) bad.push(`sets: id ${set.id} used twice`);
      ids.add(set.id);
      if (Number(set.id.slice(1)) >= s.nextSetId) bad.push(`sets: id ${set.id} is not below nextSetId ${s.nextSetId}`);
      if (set.cards.length > info.size) bad.push(`sets: ${set.id} holds ${set.cards.length} of ${info.size}`);
      if (!set.cards.length && !set.house && !set.hotel) bad.push(`sets: ${set.id} is empty`);
      for (const id of set.cards) {
        place(id, `set ${set.id}`);
        const c = cardOf(id);
        const ok = c.kind === 'property' ? c.group === set.group : c.kind === 'wild' && c.groups.includes(set.group);
        if (!ok) bad.push(`sets: ${id} cannot be ${set.group}`);
      }
      if (set.house) {
        place(set.house, `house ${set.id}`);
        const c = cardOf(set.house);
        if (c.kind !== 'action' || c.action !== 'makan') bad.push(`buildings: ${set.house} is no house`);
      }
      if (set.hotel) {
        place(set.hotel, `hotel ${set.id}`);
        const c = cardOf(set.hotel);
        if (c.kind !== 'action' || c.action !== 'hotel') bad.push(`buildings: ${set.hotel} is no hotel`);
        if (!set.house) bad.push(`buildings: hotel without a house on ${set.id}`);
      }
      if ((set.house || set.hotel) && !info.buildable) bad.push(`buildings: on ${set.group}`);
      if (set.cards.length && set.cards.length < info.size) part.set(set.group, (part.get(set.group) ?? 0) + 1);
    }
    for (const [g, n] of part) if (n > 1) bad.push(`sets: seat ${seat} has ${n} part sets of ${g}`);
    if (p.hand.length > s.config.handLimit && (s.phase === 'awaitDraw' || (seat !== s.turn.seat && s.phase !== 'over'))) {
      bad.push(`hand: seat ${seat} holds ${p.hand.length} outside their turn`);
    }
  });
  const deck = dealtIn(s.config);
  for (let i = 0; i < seen.length; i++) if (Boolean(seen[i]) !== Boolean(deck[i])) bad.push(`cards: ${ALL[i]!.id} ${seen[i] ? 'should be in the box' : 'is nowhere'}`);

  if (s.turn.playsUsed > s.config.playsPerTurn || s.turn.playsUsed < 0) bad.push(`plays: ${s.turn.playsUsed} used`);
  if (s.turn.extensionsUsed > s.config.extensions) bad.push('clock: too many extensions');
  const st = (s.pending?.targets ?? []).map((t) => t.status);
  const open = st.some((x) => x === 'deciding' || x === 'countered');
  const paying = st.includes('paying');
  if (s.phase === 'reaction' ? !open || paying : s.phase === 'payment' ? open || !paying : s.pending !== null) {
    bad.push(`phase: ${s.phase} with targets [${st.join()}]`);
  }
  if (s.phase !== 'over') {
    if ((s.turn.deadline === null) !== (s.pending !== null)) bad.push('clock: turn deadline and pending card disagree');
    if (s.turn.drawn !== (s.phase !== 'awaitDraw')) bad.push(`phase: ${s.phase} but drawn is ${s.turn.drawn}`);
    if (s.phase === 'discard' && s.players[s.turn.seat]!.hand.length <= s.config.handLimit) bad.push('phase: discard with a small hand');
    if (s.winner !== null) bad.push('win: a winner before the end');
    if (s.config.stuckGame === 'tiebreak' && s.turn.dryTurns >= s.players.length) bad.push(`tiebreak: ${s.turn.dryTurns} dry turns and no decision`);
    if (s.config.roundLimit && s.turn.number > s.config.roundLimit * s.players.length) bad.push(`rounds: turn ${s.turn.number} is past the limit`);
    const due = shouldWin(s, s.players);
    if (due !== null) bad.push(`win: seat ${due} qualifies but the game goes on`);
  } else if (s.winner === null) bad.push('win: over without a winner');
  else if (wonBy(s) === 'tiebreak' || wonBy(s) === 'rounds') {
    if (wonBy(s) === 'rounds') {
      if (!s.config.roundLimit || s.turn.number !== s.config.roundLimit * s.players.length) bad.push(`rounds: decided on turn ${s.turn.number}, limit ${s.config.roundLimit}`);
    } else if (s.config.stuckGame !== 'tiebreak') bad.push('tiebreak: the flag is off');
    else if (s.drawPile.length || s.discard.length) bad.push('tiebreak: there were cards left to draw');
    if (tiebreak(s.players) !== s.winner) bad.push(`tiebreak: seat ${s.winner} won, seat ${tiebreak(s.players)} ranks first`);
  } else if (fullGroupsOf(s.players[s.winner]!.sets).length < s.config.setsToWin) bad.push(`win: seat ${s.winner} does not have the sets`);
  else if (inBank(s.players[s.winner]!.bank) < s.config.moneyToWin) bad.push(`win: seat ${s.winner} does not have the money`);
  return bad;
}

export type WonBy = 'sets' | 'tiebreak' | 'rounds';
export function wonBy(s: GameState): WonBy | null {
  const e = s.log.at(-1);
  return e?.type === 'won' ? e.by : null;
}

const inBank = (ids: readonly CardId[]): number => { let n = 0; for (const id of ids) n += cardOf(id).value; return n; };

function shouldWin(s: Pick<GameState, 'config' | 'turn'>, players: readonly { sets: Parameters<typeof fullGroupsOf>[0]; bank: readonly CardId[] }[]): number | null {
  const has = (i: number): boolean => fullGroupsOf(players[i]!.sets).length >= s.config.setsToWin && inBank(players[i]!.bank) >= s.config.moneyToWin;
  if (has(s.turn.seat)) return s.turn.seat;
  if (s.config.winCheck === 'ownTurnOnly') return null;
  for (let i = 0; i < players.length; i++) if (has(i)) return i;
  return null;
}

type Status = Pick<TargetState, 'seat' | 'status' | 'deadline' | 'nahis'>;
const PLAY_TYPES = new Set<string>(['bank', 'layProperty', 'build', 'chalo', 'kabza', 'chori', 'adlaBadli', 'vasooli', 'shagun', 'rent']);
const CARD_PLAYS = new Set<string>(['chalo', 'kabza', 'chori', 'adlaBadli', 'vasooli', 'shagun', 'rent']);
const RESPONSES = new Set<string>(['nahi', 'accept', 'pay', 'timeout']);

/** Check one accepted step. `inspect(next)` is included. */
export function checkStep(prev: GameState, action: Action, now: number, next: GameState, events: readonly GameEvent[]): string[] {
  const bad = inspect(next);
  const cfg = prev.config;
  const say = (m: string): void => { bad.push(m); };
  if (next.version !== prev.version + 1) say(`version: ${prev.version} to ${next.version}`);
  if (next.log.length !== prev.log.length + events.length) say('log: length does not match the events returned');
  let seq = prev.log.at(-1)?.seq ?? -1;
  events.forEach((e, i) => {
    if (e.seq !== ++seq) say(`log: seq ${e.seq}, wanted ${seq}`);
    if (e.at !== now) say(`log: ${e.type} is stamped ${e.at}, not ${now}`);
    if (next.log[prev.log.length + i]?.seq !== e.seq) say('log: events and state.log differ');
  });
  if ((next.config !== cfg && JSON.stringify(next.config) !== JSON.stringify(cfg)) || next.seed !== prev.seed) say('config or seed changed');

  // The table as the referee sees it.
  const P: MPlayer[] = prev.players.map(toModel);
  let pile = prev.drawPile;
  let taken = 0; // cards drawn from the top of `pile`
  let limbo: Set<CardId> | null = null; // the reshuffled pile, order unknown
  let discard = prev.discard.slice();
  const turn = { ...prev.turn };
  const timeouts = prev.players.map((p) => p.timeouts);
  let phase = prev.phase;
  let winner: number | null = null;
  let by: WonBy[] = ['sets'];
  let fresh = prev.nextSetId;
  const freshN = (): number => fresh++;
  let drawn = 0;
  let wantDraw = 0;
  let turnOpen = true;
  const setEvents: string[] = [];
  const gotSetEvents: string[] = [];

  const flip = action.type === 'connection' ? action : null;
  const conn = prev.players.map((p) => ({ connected: p.connected, disconnectedAt: p.disconnectedAt }));
  if (flip) conn[flip.seat] = { connected: flip.connected, disconnectedAt: flip.connected ? null : now };
  const eff = (seat: number, d: number | null): number | null => effective({ ...prev, players: prev.players.map((p, i) => ({ ...p, ...conn[i]! })) }, seat, d);

  /** Run a change to the sets, tidy up, note completions, and look for a win. */
  const change = (seats: number[], fn: () => void): void => {
    const count = (i: number): Map<Group, number> => {
      const m = new Map<Group, number>();
      for (const s of P[i]!.sets) if (isFull(s)) m.set(s.group, (m.get(s.group) ?? 0) + 1);
      return m;
    };
    const before = seats.map(count);
    fn();
    seats.forEach((i, k) => {
      normalise(P[i]!);
      const after = count(i);
      for (const g of new Set([...before[k]!.keys(), ...after.keys()])) {
        const d = (after.get(g) ?? 0) - (before[k]!.get(g) ?? 0);
        // Two full sets of one group can break in one payment. The event has no count, so once is enough.
        if (d !== 0) setEvents.push(`${d > 0 ? 'setCompleted' : 'setBroken'} ${i} ${g}`);
      }
    });
    winner = shouldWin({ config: cfg, turn }, P);
  };
  const fromHand = (seat: number, card: CardId): void => {
    const h = P[seat]!.hand;
    const i = h.indexOf(card);
    if (i < 0) say(`${card} was not in the hand of seat ${seat}`);
    else h.splice(i, 1);
  };
  const setWith = (seat: number, card: CardId) => P[seat]!.sets.find((s) => s.cards.includes(card));
  const loose = (seat: number, card: CardId, what: string): Group | null => {
    const s = setWith(seat, card);
    if (!s) { say(`${what}: ${card} is not a property of seat ${seat}`); return null; }
    if (isFull(s)) say(`${what}: ${card} is in a full set`);
    s.cards.splice(s.cards.indexOf(card), 1);
    return s.group;
  };
  const cardPlay = CARD_PLAYS.has(action.type);
  const pend = prev.pending;
  let effect: PendingEffect | null = pend?.effect ?? null;
  let source = pend?.source ?? turn.seat;
  let playedCards: CardId[] = [...(pend?.cards ?? [])];
  let targets: number[] | null = null;

  for (const e of events) {
    if (winner !== null && !['won', 'setCompleted', 'setBroken'].includes(e.type)) say(`win: ${e.type} after seat ${winner} had won`);
    switch (e.type) {
      case 'dealt': say('log: dealt after the start'); break;
      case 'turnStarted': {
        if (turnOpen) say('turn: started before the last one ended');
        turnOpen = true;
        const seat = (turn.seat + 1) % P.length;
        if (e.seat !== seat || e.turn !== turn.number + 1) say(`turn: ${e.seat}/${e.turn}, wanted ${seat}/${turn.number + 1}`);
        Object.assign(turn, { seat, number: turn.number + 1, playsUsed: 0, drawn: false, startedAt: now, deadline: now + cfg.turnSeconds * 1000, extensionsUsed: 0 });
        phase = 'awaitDraw';
        if (cfg.winCheck === 'ownTurnOnly') winner = shouldWin({ config: cfg, turn }, P);
        break;
      }
      case 'drew': {
        if (e.seat !== turn.seat) say('draw: not the active seat');
        if (e.count !== e.cards.length) say('draw: count and cards differ');
        if (!turn.drawn) {
          if (wantDraw === 0) wantDraw = drawFor(cfg, P[e.seat]!.hand.length);
        } else wantDraw = 2;
        for (const id of e.cards) {
          if (taken < pile.length) {
            if (pile[taken] !== id) say(`draw: got ${id}, the top was ${pile[taken]}`);
            taken++;
          } else if (!limbo?.delete(id)) say(`draw: ${id} came from nowhere`);
          P[e.seat]!.hand.push(id);
        }
        drawn += e.count;
        const empty = taken >= pile.length && !(limbo?.size) && discard.length === 0;
        if (drawn > wantDraw) say(`draw: ${drawn} cards, wanted ${wantDraw}`);
        if (drawn === wantDraw || empty) { turn.drawn = true; if (phase === 'awaitDraw') phase = 'action'; drawn = 0; wantDraw = 0; }
        break;
      }
      case 'reshuffled': {
        const need = turn.drawn ? 2 : drawFor(cfg, P[turn.seat]!.hand.length);
        if (pile.length - taken + (limbo?.size ?? 0) >= need - (wantDraw ? drawn : 0)) say('reshuffle: the pile still covered the draw');
        if (e.count !== discard.length) say(`reshuffle: ${e.count}, the discard had ${discard.length}`);
        limbo = new Set([...(limbo ?? []), ...discard]);
        discard = [];
        break;
      }
      case 'banked': {
        if (e.card === null) { say('bank: the engine hid the card'); break; }
        fromHand(e.seat, e.card);
        const k = cardOf(e.card).kind;
        if (k === 'property' || k === 'wild') say(`bank: ${e.card} cannot be banked`);
        P[e.seat]!.bank.push(e.card);
        turn.playsUsed++;
        winner = shouldWin({ config: cfg, turn }, P);
        break;
      }
      case 'laidProperty':
        fromHand(e.seat, e.card);
        change([e.seat], () => addProperty(P[e.seat]!, e.card, e.group, freshN));
        turn.playsUsed++;
        break;
      case 'movedWild':
        change([e.seat], () => {
          const s = setWith(e.seat, e.card);
          if (!s) { say(`moveWild: ${e.card} is not there`); return; }
          if (s.group !== e.from || e.from === e.to) say(`moveWild: ${s.group}, event says ${e.from} to ${e.to}`);
          s.cards.splice(s.cards.indexOf(e.card), 1);
          addProperty(P[e.seat]!, e.card, e.to, freshN);
        });
        break;
      case 'built': {
        fromHand(e.seat, e.card);
        const s = P[e.seat]!.sets.find((x) => x.id === e.setId);
        const c = cardOf(e.card);
        if (!s || !isFull(s) || !GROUP_INFO[s.group].buildable) { say(`build: not on a full buildable set (${e.setId})`); break; }
        if (e.building === 'house') {
          if (s.house || c.kind !== 'action' || c.action !== 'makan') say('build: bad house');
          s.house = e.card;
        } else {
          if (!s.house || s.hotel || c.kind !== 'action' || c.action !== 'hotel') say('build: bad hotel');
          s.hotel = e.card;
        }
        turn.playsUsed++;
        break;
      }
      case 'movedBuildings':
        change([e.seat], () => {
          const a = P[e.seat]!.sets.find((x) => x.id === e.fromSet);
          const b = P[e.seat]!.sets.find((x) => x.id === e.toSet);
          if (!a?.house || !b || a === b || !isFull(b) || b.house || b.hotel || !GROUP_INFO[b.group].buildable) { say('moveBuildings: illegal'); return; }
          b.house = a.house; b.hotel = a.hotel; a.house = null; a.hotel = null;
        });
        break;
      case 'playedAction': {
        const [first] = e.cards;
        const c = first ? cardOf(first) : null;
        if (c?.kind === 'action' && (c.action === 'makan' || c.action === 'hotel')) break; // told again by `built`
        for (const id of e.cards) { fromHand(e.seat, id); discard.push(id); }
        turn.playsUsed += e.cards.length;
        source = e.seat;
        playedCards = [...e.cards];
        targets = [...e.targets];
        break;
      }
      case 'charged': {
        const owed = cardPlay ? expectedAmount(action, P[source]!) : effect?.type === 'charge' ? effect.amount : -1;
        if (e.by !== source || e.amount !== owed) say(`charge: ${e.amount} by ${e.by}, wanted ${owed} by ${source}`);
        break;
      }
      case 'nahi': {
        fromHand(e.seat, e.card);
        const c = cardOf(e.card);
        if (c.kind !== 'action' || c.action !== 'nahi') say(`nahi: ${e.card}`);
        discard.push(e.card);
        break;
      }
      case 'cancelled': case 'accepted': case 'extended': case 'connection': break;
      case 'paid': {
        const due = effect?.type === 'charge' ? effect.amount : cardPlay ? expectedAmount(action, P[source]!) : -1;
        const debtor = P[e.seat]!;
        if (e.to !== source) say(`pay: to ${e.to}, wanted ${source}`);
        if (e.due !== due) say(`pay: due ${e.due}, wanted ${due}`);
        if (e.total !== sum(e.cards)) say(`pay: total ${e.total}, cards add to ${sum(e.cards)}`);
        const fault = payFault(debtor, e.cards, due, cfg);
        if (fault) say(`pay: ${fault} (${e.cards.join()} for ${due})`);
        if (forced(debtor, due)) {
          if (!e.auto) say('pay: a forced payment should be auto');
          if (e.cards.length !== reachable(debtor, due, cfg).length) say('pay: forced, but something payable was kept');
        } else if (e.auto) {
          const want = bestPayment(debtor, due, cfg);
          if (action.type !== 'timeout') say('pay: auto without a timeout');
          if ([...e.cards].sort().join() !== want.join()) say(`pay: auto gave ${[...e.cards].sort().join()}, wanted ${want.join()}`);
        }
        const wilds: [CardId, Group][] = [];
        change([e.seat, e.to], () => {
          for (const id of e.cards) {
            const b = debtor.bank.indexOf(id);
            if (b >= 0) { debtor.bank.splice(b, 1); P[e.to]!.bank.push(id); continue; }
            const s = debtor.sets.find((x) => x.cards.includes(id) || x.house === id || x.hotel === id);
            if (!s) { say(`pay: ${id} was not on the table`); continue; }
            if (s.house === id) { s.house = null; P[e.to]!.bank.push(id); } else if (s.hotel === id) { s.hotel = null; P[e.to]!.bank.push(id); } else {
              s.cards.splice(s.cards.indexOf(id), 1);
              wilds.push([id, s.group]);
            }
          }
          for (const [id, g] of wilds) addProperty(P[e.to]!, id, g, freshN);
        });
        break;
      }
      case 'stole': {
        const eff0 = effect ?? (action.type === 'chori' ? { type: 'chori' as const, take: action.take } : null);
        if (eff0?.type !== 'chori' || eff0.take !== e.card || e.seat !== source) say('chori: wrong card or thief');
        change([e.from, e.seat], () => {
          const g = loose(e.from, e.card, 'chori');
          if (g) addProperty(P[e.seat]!, e.card, g, freshN);
        });
        break;
      }
      case 'swapped':
        if (effect?.type !== 'adlaBadli' || effect.take !== e.took || effect.give !== e.gave || e.seat !== source) say('adlaBadli: wrong cards');
        change([e.seat, e.with], () => {
          const g1 = loose(e.seat, e.gave, 'adlaBadli');
          const g2 = loose(e.with, e.took, 'adlaBadli');
          for (const p of [P[e.seat]!, P[e.with]!]) p.sets = p.sets.filter((s) => s.cards.length || s.house || s.hotel);
          if (g2) addProperty(P[e.seat]!, e.took, g2, freshN);
          if (g1) addProperty(P[e.with]!, e.gave, g1, freshN);
        });
        break;
      case 'tookSet':
        change([e.from, e.seat], () => {
          const s = effect?.type === 'kabza' ? P[e.from]!.sets.find((x) => x.id === (effect as { setId: string }).setId) : undefined;
          if (!s || !isFull(s) || s.group !== e.group || e.seat !== source) { say('kabza: wrong set'); return; }
          P[e.from]!.sets.splice(P[e.from]!.sets.indexOf(s), 1);
          P[e.seat]!.sets.push({ ...s, id: null });
          for (const id of s.cards) if (!e.cards.includes(id)) say(`kabza: ${id} is missing from the event`);
        });
        break;
      case 'setCompleted': case 'setBroken': gotSetEvents.push(`${e.type} ${e.seat} ${e.group}`); break;
      case 'discarded': {
        const h = P[e.seat]!.hand;
        if (e.seat !== turn.seat || h.length - e.cards.length !== cfg.handLimit) say(`discard: ${e.cards.length} from ${h.length}`);
        if (e.auto !== (action.type === 'timeout')) say('discard: auto flag');
        if (e.auto && [...e.cards].sort().join() !== autoDiscard(h, cfg.handLimit).sort().join()) say(`discard: auto gave up ${e.cards.join()}, wanted ${autoDiscard(h, cfg.handLimit).join()}`);
        for (const id of e.cards) { fromHand(e.seat, id); discard.push(id); }
        break;
      }
      case 'turnEnded': {
        if (e.seat !== turn.seat) say('turn: the wrong seat ended');
        if (!turn.drawn) say('turn: ended without a draw');
        if (P[e.seat]!.hand.length > cfg.handLimit) say(`hand: ${P[e.seat]!.hand.length} at the end of a turn`);
        if ((e.reason === 'timeout') !== (action.type === 'timeout')) say(`turn: reason ${e.reason} on ${action.type}`);
        if (e.reason === 'timeout') {
          timeouts[e.seat]!++;
          const d = turn.deadline ?? now + (pend?.turnMsLeft ?? 0);
          if (eff(e.seat, d)! > now) say('clock: the turn was ended early');
        }
        turnOpen = false;
        // Rulings R15: nothing left in either pile and no card played, a chalo that only drew itself back aside.
        const dry = taken >= pile.length && !limbo?.size && discard.length === 0
          && turn.playsUsed === idleChalos(sinceTurnStart([...sinceTurnStart(prev.log), ...events.slice(0, events.indexOf(e))]));
        turn.dryTurns = dry ? turn.dryTurns + 1 : 0;
        if (cfg.stuckGame === 'tiebreak' && turn.dryTurns >= P.length) { winner = tiebreak(P); by = ['tiebreak']; }
        // The last turn of the last round. If the table was also stuck, the documents do not say which name to give.
        if (cfg.roundLimit && turn.number === cfg.roundLimit * P.length) { by = winner === null ? ['rounds'] : ['rounds', ...by]; winner = tiebreak(P); }
        break;
      }
      case 'won': {
        if (!by.includes(e.by)) say(`win: by ${e.by}, wanted ${by.join(' or ')}`);
        if (winner !== e.seat) say(`win: seat ${e.seat} declared, the referee has ${winner}`);
        const mine = fullGroupsOf(P[e.seat]!.sets).sort().join();
        if ([...e.groups].sort().join() !== mine) say(`win: groups ${e.groups.join()}, has ${mine}`);
        break;
      }
    }
  }

  // Did the action do what it says?
  const main = events[0];
  const want: Partial<Record<Action['type'], GameEvent['type'][]>> = {
    draw: ['drew', 'reshuffled'], bank: ['banked'], layProperty: ['laidProperty'], moveWild: ['movedWild'],
    moveBuildings: ['movedBuildings'], build: ['built', 'playedAction'], nahi: ['nahi'], accept: ['accepted', 'cancelled'],
    pay: ['paid'], discard: ['discarded'], extend: ['extended'], connection: ['connection'],
  };
  const w = cardPlay ? ['playedAction'] : want[action.type];
  if (w && !(main && w.includes(main.type))) say(`events: ${action.type} began with ${main?.type}`);
  // `cancelled` names the player the card did nothing to, not the one who gave way.
  const actor = main?.type === 'cancelled' && action.type === 'accept' ? action.against : 'seat' in action ? action.seat : null;
  if (actor !== null && main && 'seat' in main && main.seat !== actor) say('events: wrong seat');
  for (const e of events) {
    if (e.type === 'accepted' && (e.by !== source || e.auto !== (action.type === 'timeout'))) say('accepted: by or auto');
    if (e.type === 'cancelled' && e.by !== source) say('cancelled: by');
  }
  if ('card' in action) {
    const c = main && ('card' in main ? main.card : 'cards' in main ? main.cards[0] : null);
    if (c !== action.card) say(`events: ${action.card} was named, ${c} was used`);
  }
  if (main?.type === 'laidProperty' && action.type === 'layProperty' && main.group !== action.group) say('layProperty: group');
  if (main?.type === 'movedWild' && action.type === 'moveWild' && main.to !== action.group) say('moveWild: group');
  if (main?.type === 'paid' && action.type === 'pay' && [...main.cards].sort().join() !== [...action.cards].sort().join()) say('pay: other cards were taken');
  if (main?.type === 'discarded' && action.type === 'discard' && [...main.cards].sort().join() !== [...action.cards].sort().join()) say('discard: other cards went');
  const spent = action.type === 'rent' ? 1 + action.doubles.length : PLAY_TYPES.has(action.type) ? 1 : 0;
  if (spent && turn.playsUsed !== prev.turn.playsUsed + spent) say(`plays: ${action.type} spent ${turn.playsUsed - prev.turn.playsUsed}, wanted ${spent}`);
  if (action.type === 'endTurn') {
    if (prev.players[action.seat]!.hand.length > cfg.handLimit) phase = 'discard';
    else if (winner === null && turn.number !== prev.turn.number + 1) say('endTurn: the turn did not pass');
  }
  if (action.type === 'discard' && winner === null && turn.number !== prev.turn.number + 1) say('discard: the turn did not pass');
  if (action.type === 'extend') {
    turn.extensionsUsed++;
    turn.deadline = (turn.deadline ?? 0) + cfg.extensionSeconds * 1000;
    if (main?.type === 'extended' && main.deadline !== turn.deadline) say('extend: event deadline');
  }
  if (!turnOpen && winner === null) say('turn: ended and nobody started');
  if (drawn) say(`draw: stopped at ${drawn} of ${wantDraw}`);

  // The card being resolved.
  let pending: { targets: Status[] } | null = pend ? { targets: pend.targets.map((t) => ({ ...t })) } : null;
  if (cardPlay && action.type !== 'chalo') {
    const seats = targetSeats(action, prev);
    if ([...(targets ?? [])].sort().join() !== seats.join()) say(`targets: ${targets?.join()}, wanted ${seats.join()}`);
    effect = effectOf(action, toModel(prev.players[source]!));
    const live = seats.filter((t) => effect!.type !== 'charge'
      || payables(prev.players[t]!).length > 0 || (cfg.anyWildPays && reachable(prev.players[t]!, 1, cfg).length > 0));
    pending = live.length ? { targets: seats.map((seat) => ({ seat, nahis: 0,
      status: live.includes(seat) ? 'deciding' : 'settled', deadline: live.includes(seat) ? now + cfg.nahiSeconds * 1000 : null })) } : null;
  }
  if (pending) {
    const find = (seat: number): Status | undefined => pending!.targets.find((t) => t.seat === seat);
    const window = now + cfg.nahiSeconds * 1000;
    if (action.type === 'nahi' || action.type === 'accept') {
      const mine = action.seat !== source;
      const t = find(mine ? action.seat : action.against);
      if (!t || t.status !== (mine ? 'deciding' : 'countered') || (mine && action.against !== source)) say(`reaction: ${action.type} was not awaited`);
      else if (action.type === 'nahi') { t.status = mine ? 'countered' : 'deciding'; t.nahis++; t.deadline = window; } else { t.status = mine ? 'accepted' : 'cancelled'; t.deadline = null; }
    }
    if (action.type === 'pay') {
      const t = find(action.seat);
      if (t?.status !== 'paying') say('pay: nobody asked');
      else { t.status = 'settled'; t.deadline = null; }
    }
    const late = (seat: number, d: number | null): boolean => action.type === 'timeout' && (eff(seat, d) ?? Infinity) <= now;
    for (const t of pending.targets) {
      if (t.status === 'deciding' && late(t.seat, t.deadline)) { t.status = 'accepted'; t.deadline = null; }
      if (t.status === 'countered' && late(source, t.deadline)) { t.status = 'cancelled'; t.deadline = null; }
    }
    if (!pending.targets.some((t) => t.status === 'deciding' || t.status === 'countered')) {
      if (effect?.type === 'charge') {
        const due = effect.amount;
        for (const t of pending.targets) {
          if (t.status !== 'accepted') continue;
          if (forced(prev.players[t.seat]!, due)) t.status = 'settled';
          else { t.status = 'paying'; t.deadline = now + cfg.paySeconds * 1000; }
        }
        for (const t of pending.targets) if (t.status === 'paying' && late(t.seat, t.deadline)) { t.status = 'settled'; t.deadline = null; }
      } else {
        const hit = pending.targets[0]!.status === 'accepted';
        const did = events.some((e) => e.type === 'stole' || e.type === 'swapped' || e.type === 'tookSet');
        if (hit !== did) say(`effect: ${effect?.type} ${hit ? 'was accepted and did nothing' : 'was cancelled and still happened'}`);
      }
      if (!pending.targets.some((t) => t.status === 'paying')) pending = null;
    }
    const paidNow = events.filter((e) => e.type === 'paid' && e.cards.length).length;
    if (effect?.type === 'charge' && winner === null) {
      const before = (pend?.targets ?? []).filter((t) => t.status === 'settled').length
        + (pend ? 0 : targetSeats(action, prev).filter((t) => reachable(prev.players[t]!, 1, cfg).length === 0).length);
      const settled = pending ? pending.targets.filter((t) => t.status === 'settled').length
        : (pend?.targets.length ?? targetSeats(action, prev).length) - cancelledCount(pend?.targets, action, source, prev, eff, now);
      if (settled - before !== paidNow) say(`pay: ${paidNow} payments, wanted ${settled - before}`);
    }
  }

  // Compare with what the engine says.
  if (winner !== null) {
    if (next.phase !== 'over' || next.winner !== winner || next.pending) say(`win: seat ${winner} should have won, engine has ${next.phase}/${next.winner}`);
    if (events.at(-1)?.type !== 'won') say('win: no final won event');
    for (const k of ['number', 'seat', 'playsUsed', 'drawn', 'dryTurns'] as const) if (next.turn[k] !== turn[k]) say(`turn.${k} at the end: ${next.turn[k]}, wanted ${turn[k]}`);
  } else {
    if (next.phase === 'over') say('win: the game ended without a winner');
    if (pending) {
      if (!next.pending) say('pending: the engine dropped it');
      else {
        const a = pending.targets.filter((t) => t.status !== 'settled').map(show).sort().join(' ');
        const b = next.pending.targets.filter((t) => t.status !== 'settled').map(show).sort().join(' ');
        if (a !== b) say(`pending: engine [${b}], wanted [${a}]`);
        if (next.pending.source !== source || next.pending.cards.join() !== playedCards.join()) say('pending: source or cards');
        if (key(next.pending.effect) !== key(effect)) say(`pending: effect ${key(next.pending.effect)}, wanted ${key(effect)}`);
        for (const t of next.pending.targets) {
          if (t.status === 'paying' && effect?.type === 'charge' && t.due !== effect.amount) say(`pending: seat ${t.seat} owes ${t.due}`);
        }
        const left = pend ? pend.turnMsLeft : Math.max(0, (prev.turn.deadline ?? 0) - now);
        if (next.pending.turnMsLeft !== left) say(`clock: ${next.pending.turnMsLeft} ms kept, wanted ${left}`);
      }
      turn.deadline = null;
    } else {
      if (next.pending) say('pending: should be finished');
      if (pend && turn.number === prev.turn.number) turn.deadline = now + pend.turnMsLeft;
      if (pend) phase = turn.number === prev.turn.number ? 'action' : phase;
      if (next.phase !== phase) say(`phase: ${next.phase}, wanted ${phase}`);
    }
    for (const k of ['number', 'seat', 'playsUsed', 'drawn', 'startedAt', 'deadline', 'extensionsUsed', 'dryTurns'] as const) {
      if (next.turn[k] !== turn[k]) say(`turn.${k}: ${next.turn[k]}, wanted ${turn[k]}`);
    }
  }
  const ended = events.filter((e) => e.type === 'turnEnded').map((e) => e.seat);
  if (new Set(ended).size !== ended.length) say(`clock: one timeout ended a seat's turn twice (${ended.join()})`);
  if (action.type === 'timeout' && next.phase !== 'over') {
    // Only a seat whose turn this very timeout already ended may be left waiting.
    const still = waits(next).filter((x) => !(x.until > now) && !ended.includes(x.seat));
    if (still.length) say(`clock: seat ${still[0]!.seat} had expired and was left`);
  }

  P.forEach((p, i) => {
    const q = next.players[i]!;
    same(`hand ${i}`, p.hand, q.hand, say);
    same(`bank ${i}`, p.bank, q.bank, say);
    const quick = p.sets.length === q.sets.length && p.sets.every((x, k) => sameSet(x, q.sets[k]!));
    const a = quick ? '' : p.sets.map(setKey).sort().join(' ');
    const b = quick ? '' : q.sets.map(setKey).sort().join(' ');
    if (quick) { /* identical, the usual case */ } else if (a !== b) say(`sets ${i}: engine {${b}}, wanted {${a}}`);
    else for (const s of p.sets) {
      if (s.id && !q.sets.some((x) => x.id === s.id && setKey(x) === setKey(s))) say(`sets ${i}: ${s.id} changed its id`);
    }
    if (q.timeouts !== timeouts[i]) say(`timeouts ${i}: ${q.timeouts}, wanted ${timeouts[i]}`);
    if (q.connected !== conn[i]!.connected || q.disconnectedAt !== conn[i]!.disconnectedAt) say(`connection ${i}`);
    if (q.id !== prev.players[i]!.id || q.name !== prev.players[i]!.name) say(`identity ${i} changed`);
  });
  same('discard', discard, next.discard, say);
  if (cardPlay && !limbo && next.discard.length && !events.some((e) => e.type === 'discarded') && playedCards.length
    && !playedCards.includes(next.discard.at(-1)!)) say('discard: the played card is not on top');
  if (limbo) same('draw pile', [...pile.slice(taken), ...limbo], next.drawPile, say);
  else {
    let ok = next.drawPile.length === pile.length - taken;
    for (let i = 0; ok && i < next.drawPile.length; i++) ok = next.drawPile[i] === pile[taken + i];
    if (!ok) say('draw pile: order or size changed');
  }
  if (setEvents.sort().join() !== gotSetEvents.sort().join()) say(`set events: [${gotSetEvents.join()}], wanted [${setEvents.join()}]`);
  if (!RESPONSES.has(action.type) && pend && action.type !== 'connection') say(`phase: ${action.type} was accepted while a card was pending`);
  return bad;
}

/** The events of the turn that is still going at the end of `log`. */
function sinceTurnStart(log: readonly GameEvent[]): readonly GameEvent[] {
  let i = log.length;
  while (i > 0 && log[i - 1]!.type !== 'turnStarted') i--;
  return log.slice(i);
}
/** Chalos that gave their player nothing but the same chalo. */
function idleChalos(turn: readonly GameEvent[]): number {
  let n = 0;
  turn.forEach((e, i) => {
    if (e.type !== 'playedAction') return;
    const c = cardOf(e.cards[0]!);
    if (c.kind !== 'action' || c.action !== 'chalo') return;
    const got: CardId[] = [];
    for (const f of turn.slice(i + 1)) { if (f.type === 'drew') got.push(...f.cards); else if (f.type !== 'reshuffled') break; }
    if (got.length === 1 && got[0] === c.id) n++;
  });
  return n;
}

const show = (t: Status): string => `${t.seat}:${t.status}:${t.nahis}:${t.status === 'accepted' || t.status === 'cancelled' ? '-' : t.deadline}`;
const setKey = (s: { group: string; cards: readonly string[]; house: string | null; hotel: string | null }): string =>
  `${s.group}(${[...s.cards].sort().join()})${s.house ? '+' + s.house : ''}${s.hotel ? '+' + s.hotel : ''}`;
const sameSet = (a: MSet, b: SetState): boolean => a.id === b.id && a.group === b.group && a.house === b.house && a.hotel === b.hotel
  && a.cards.length === b.cards.length && a.cards.every((c, i) => c === b.cards[i]);
const key = (o: object | null): string => (o ? JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))) : 'null');

function same(what: string, a: readonly string[], b: readonly string[], say: (m: string) => void): void {
  if (a.length === b.length) {
    let ordered = true;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { ordered = false; break; }
    if (ordered) return;
    if ([...a].sort().join() === [...b].sort().join()) return;
  }
  say(`${what}: engine [${b.filter((x) => !a.includes(x)).join()}] extra, [${a.filter((x) => !b.includes(x)).join()}] missing`);
}

/** Targets that end as cancelled in the step that closes the card. */
function cancelledCount(ts: readonly TargetState[] | undefined, action: Action, source: number, prev: GameState,
  eff: (seat: number, d: number | null) => number | null, now: number): number {
  void prev;
  return (ts ?? []).filter((t) => t.status === 'cancelled' || (t.status === 'countered'
    && ((action.type === 'accept' && action.seat === source && action.against === t.seat)
      || (action.type === 'timeout' && (eff(source, t.deadline) ?? Infinity) <= now)))).length;
}

export function targetSeats(a: Action, s: GameState): number[] {
  if (a.type === 'shagun' || (a.type === 'rent' && a.target === null)) return s.players.map((p) => p.seat).filter((x) => x !== a.seat);
  return 'target' in a && a.target !== null ? [a.target] : [];
}

function expectedAmount(a: Action, p: MPlayer): number {
  if (a.type === 'vasooli') return 5;
  if (a.type === 'shagun') return 2;
  return a.type === 'rent' ? rentOf(p.sets, a.group) * 2 ** a.doubles.length : -1;
}

function effectOf(a: Action, p: MPlayer): PendingEffect {
  switch (a.type) {
    case 'kabza': return { type: 'kabza', setId: a.setId };
    case 'chori': return { type: 'chori', take: a.take };
    case 'adlaBadli': return { type: 'adlaBadli', take: a.take, give: a.give };
    case 'vasooli': case 'shagun': return { type: 'charge', reason: a.type, amount: expectedAmount(a, p), group: null };
    case 'rent': return { type: 'charge', reason: 'rent', amount: expectedAmount(a, p), group: a.group };
    default: throw new Error(`no effect for ${a.type}`);
  }
}

/** The first state: the right number each, nothing on the table, seat 0 to draw. */
export function checkStart(s: GameState, players: readonly { id: string }[], now: number): string[] {
  const bad = inspect(s);
  if (s.players.map((p) => p.id).sort().join() !== players.map((p) => p.id).sort().join()) bad.push('start: players');
  for (const p of s.players) if (p.hand.length !== Math.min(s.config.startHand, s.config.handLimit) || p.bank.length || p.sets.length || !p.connected) bad.push(`start: seat ${p.seat}`);
  if (s.discard.length) bad.push('start: piles');
  const t = s.turn;
  if (s.phase !== 'awaitDraw' || t.seat !== 0 || t.number !== 1 || t.playsUsed || t.drawn || t.deadline !== now + s.config.turnSeconds * 1000) bad.push('start: turn');
  s.log.forEach((e, i) => { if (e.seq !== (s.log[0]?.seq ?? 0) + i) bad.push('start: seq'); });
  return bad;
}
