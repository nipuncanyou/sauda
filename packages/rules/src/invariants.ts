import {
  card, CARDS, deckOf, GROUP_INFO,
  type CardId, type GameState, type PlayerState,
} from '@sauda/contracts';
import { isFull } from './sets.js';
import { hasWon } from './win.js';

/** Brief 4.4, with the money rule as amended by rulings R2. Returns what is wrong, or nothing. */
export function checkInvariants(state: GameState): string[] {
  const bad: string[] = [];
  const expect = (ok: boolean, what: string) => { if (!ok) bad.push(what); };
  const { players, turn, pending, phase, config } = state;

  const seen = new Set<CardId>();
  const place = (ids: readonly CardId[], where: string) => {
    for (const id of ids) {
      expect(Object.hasOwn(CARDS, id), `unknown card ${id} in ${where}`);
      expect(!seen.has(id), `card ${id} is in two places, one of them ${where}`);
      seen.add(id);
    }
  };
  place(state.drawPile, 'draw pile');
  place(state.discard, 'discard pile');
  players.forEach((p, seat) => {
    expect(p.seat === seat, `player at index ${seat} says seat ${p.seat}`);
    place(p.hand, `hand ${seat}`);
    place(p.bank, `bank ${seat}`);
    for (const s of p.sets) place([...s.cards, s.house, s.hotel].filter((id) => id !== null), `set ${s.id}`);
  });
  const deck = deckOf(config.decks, config.without);
  for (const c of deck) expect(seen.has(c.id), `card ${c.id} is missing`);
  expect(seen.size === deck.length, 'a card that was taken out of the game is in play');
  if (bad.length > 0) return bad; // the checks below look cards up

  for (const p of players) {
    const midTurn = p.seat === turn.seat && turn.drawn;
    expect(midTurn || p.hand.length <= config.handLimit, `seat ${p.seat} holds ${p.hand.length} cards outside their turn`);
    expect(p.connected === (p.disconnectedAt === null), `seat ${p.seat} connection and disconnectedAt disagree`);
    for (const id of p.bank) expect(!['property', 'wild'].includes(card(id).kind), `property ${id} is in bank ${p.seat}`);
    checkSets(state, p, expect);
  }

  expect(turn.playsUsed >= 0 && turn.playsUsed <= config.playsPerTurn, `playsUsed is ${turn.playsUsed}`);
  expect(turn.seat < players.length, `turn belongs to missing seat ${turn.seat}`);
  expect((pending !== null) === (phase === 'reaction' || phase === 'payment'), `pending does not fit phase ${phase}`);
  expect((state.winner !== null) === (phase === 'over'), `winner does not fit phase ${phase}`);
  expect((turn.deadline === null) === (pending !== null || phase === 'over'), 'turn clock is not stopped or running as it should be');
  expect(phase === 'over' || turn.drawn === (phase !== 'awaitDraw'), `drawn is ${turn.drawn} in phase ${phase}`);
  if (pending) {
    expect(pending.source === turn.seat, 'the pending card was not played by the active player');
    for (const id of pending.cards) expect(state.discard.includes(id), `pending card ${id} is not in the discard pile`);
    const open = phase === 'reaction' ? ['deciding', 'countered'] : ['paying'];
    const waiting = pending.targets.filter((t) => ['deciding', 'countered', 'paying'].includes(t.status));
    expect(waiting.length > 0, 'the pending card waits on nobody');
    for (const t of waiting) expect(open.includes(t.status), `target ${t.seat} is ${t.status} in phase ${phase}`);
    for (const t of pending.targets) {
      expect(t.seat !== pending.source && t.seat < players.length, `target ${t.seat} is not an opponent`);
      expect((t.deadline !== null) === waiting.includes(t), `target ${t.seat} has the wrong clock for ${t.status}`);
    }
  }

  const has = (p: PlayerState) => hasWon(p, config);
  const last = state.log.at(-1);
  const tiebreak = last?.type === 'won' && last.by === 'tiebreak';
  if (tiebreak) {
    expect(state.drawPile.length + state.discard.length === 0, 'a tiebreak while cards were left to draw');
    expect(!players.some(has), 'a tiebreak although someone had won');
  } else if (last?.type === 'won' && last.by === 'rounds') {
    expect(config.roundLimit > 0 && turn.number === config.roundLimit * players.length, 'the round limit ended the game at the wrong turn');
    expect(!players.some(has), 'the round limit decided although someone had won');
  } else if (phase === 'over') expect(players.some((p) => p.seat === state.winner && has(p)), 'the winner lacks the sets to win');
  else expect(!players.some((p) => has(p) && (config.winCheck === 'immediate' || p.seat === turn.seat)), 'a win was missed');

  state.log.forEach((e, i) => {
    expect(e.seq === i, `log entry ${i} has seq ${e.seq}`);
    if (e.type !== 'paid') return;
    const values = e.cards.map((id) => card(id).value);
    expect(values.reduce((a, b) => a + b, 0) === e.total, `payment ${i} total is not the printed values`);
    expect(e.auto || e.total >= e.due, `payment ${i} is short`);
    expect(config.allowOverpay || !values.some((v) => v > 0 && e.total - v >= e.due), `payment ${i} is too large`);
  });
  return bad;
}

function checkSets(state: GameState, p: PlayerState, expect: (ok: boolean, what: string) => void): void {
  const partGroups = new Set<string>();
  for (const s of p.sets) {
    const info = GROUP_INFO[s.group];
    expect(s.cards.length <= info.size, `set ${s.id} holds more than ${info.size}`);
    expect(s.cards.length > 0 || s.house !== null, `set ${s.id} is empty`);
    for (const id of s.cards) {
      const c = card(id);
      const fits = c.kind === 'property' ? c.group === s.group : c.kind === 'wild' && c.groups.includes(s.group);
      expect(fits, `card ${id} cannot be ${s.group}`);
    }
    for (const [name, id] of [['makan', s.house], ['hotel', s.hotel]] as const) {
      if (id === null) continue;
      const c = card(id);
      expect(c.kind === 'action' && c.action === name, `${id} is not a ${name}`);
      expect(info.buildable, `${s.group} set ${s.id} has a building`);
    }
    expect(s.hotel === null || s.house !== null, `set ${s.id} has a hotel and no house`);
    expect(Number(s.id.slice(1)) < state.nextSetId, `set id ${s.id} was never issued`);
    if (s.cards.length === 0 || isFull(s)) continue;
    expect(!partGroups.has(s.group), `seat ${p.seat} has two part sets of ${s.group}`);
    partGroups.add(s.group);
  }
  const ids = state.players.flatMap((x) => x.sets.map((s) => s.id));
  expect(new Set(ids).size === ids.length, 'a set id is used twice');
}
