import { card, type PlayerState, type RulesConfig } from '@sauda/contracts';
import { fullGroups } from './sets.js';
import { emit, type Tx } from './tx.js';

export const bankTotal = (p: Pick<PlayerState, 'bank'>): number => p.bank.reduce((n, id) => n + card(id).value, 0);

/** Enough complete sets, and enough money in the bank. */
export const hasWon = (p: PlayerState, config: RulesConfig): boolean =>
  fullGroups(p).length >= config.setsToWin && bankTotal(p) >= (config.moneyToWin ?? 0);

function win(tx: Tx, seat: number, by: 'sets' | 'tiebreak' | 'rounds'): void {
  const { s } = tx;
  s.winner = seat;
  s.phase = 'over';
  s.pending = null;
  s.turn.deadline = null;
  emit(tx, { type: 'won', seat, groups: fullGroups(s.players[seat]!), by, ...(s.config.moneyToWin ? { money: bankTotal(s.players[seat]!) } : {}) });
}

export function checkWin(tx: Tx): void {
  const { s } = tx;
  const wins = (seat: number) => hasWon(s.players[seat]!, s.config);
  const active = s.turn.seat;
  let winner = wins(active) ? active : -1;
  if (winner < 0 && s.config.winCheck === 'immediate') winner = s.players.findIndex((p) => wins(p.seat));
  if (winner >= 0) win(tx, winner, 'sets');
}

/** Bank value of everything a player has on the table. */
export const tableWorth = (p: PlayerState): number =>
  [...p.bank, ...p.sets.flatMap((s) => [...s.cards, s.house, s.hotel])]
    .reduce((n, id) => n + (id ? card(id).value : 0), 0);

/** R15: most full groups, then highest worth, then most property cards, then the lowest seat. */
export function winOnTiebreak(tx: Tx, by: 'tiebreak' | 'rounds'): void {
  const properties = (p: PlayerState) => p.sets.reduce((n, s) => n + s.cards.length, 0);
  const [best] = tx.s.players.toSorted((a, b) =>
    fullGroups(b).length - fullGroups(a).length || tableWorth(b) - tableWorth(a) || properties(b) - properties(a) || a.seat - b.seat);
  win(tx, best!.seat, by);
}
