import {
  ACTION_INFO, card, GROUP_INFO,
  type Card, type CardId, type GameEvent, type Group, type Pending, type RejectCode, type RoomError, type StateView,
} from '@sauda/contracts';

/** Every line the game says, in one place. Plain English, whole sentences: who did what, to whom, and what it means. */

export const colour = (g: Group): string => GROUP_INFO[g].label;
const either = (gs: readonly Group[]) => gs.map(colour).join(' or ');
export const crore = (n: number): string => `${n} crore`;
export const cardsWord = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;

/** What a card is called, the same wherever it is written. */
export function titleOf(c: Card): string {
  switch (c.kind) {
    case 'money': return crore(c.value);
    case 'property': return c.city;
    case 'action': return ACTION_INFO[c.action].label;
    case 'rent': return c.any ? 'Rent: any colour' : `Rent: ${either(c.groups)}`;
    case 'wild': return c.any ? 'Wild property: any colour' : `Wild property: ${either(c.groups)}`;
  }
}
/** What a card does, for someone who has never seen it. */
export function textOf(c: Card): string {
  switch (c.kind) {
    case 'money': return 'Money. Put it in your bank and use it to pay other players.';
    case 'property': return `A ${colour(c.group)} property. Collect all ${GROUP_INFO[c.group].size} to complete the set.`;
    case 'action': return ACTION_INFO[c.action].text;
    case 'rent': return c.any ? 'Choose one of your colours and one player. That player pays you its rent.' : `Choose ${either(c.groups)}. Every other player pays you its rent.`;
    case 'wild': return c.any ? 'Counts as any colour you choose. It can never be used to pay.' : `Counts as ${either(c.groups)}. You choose, and can change it later.`;
  }
}
/** Inside a sentence. */
export const cardName = (id: CardId): string => {
  const c = card(id);
  return c.kind === 'wild' ? `the ${c.any ? 'any colour' : either(c.groups)} wild property` : c.kind === 'action' ? `\u201c${titleOf(c)}\u201d` : titleOf(c);
};
export const cardLabel = (id: CardId): string => {
  const c = card(id);
  return c.kind === 'money' ? `${crore(c.value)}. Money.` : `${titleOf(c)}. ${textOf(c)}${c.value ? ` Worth ${crore(c.value)}.` : ''}`;
};
export const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

export interface Cast {
  you: number; names: readonly string[];
  /** What only the table at that moment could tell, such as "2 of 3", by event number. */
  notes?: Readonly<Record<number, string>> | undefined;
}
export const castOf = (view: StateView, notes?: Cast['notes']): Cast => ({ you: view.you, names: view.players.map((p) => p.name), notes });

/** Said once, when an event arrives, while the table still shows it. */
export function noteOf(e: GameEvent, view: StateView): string | null {
  const p = 'seat' in e ? view.players[e.seat] : undefined;
  if (e.type === 'built') { const s = p?.sets.find((x) => x.id === e.setId); return s ? colour(s.group) : null; }
  if (e.type !== 'laidProperty' && e.type !== 'movedWild') return null;
  const s = p?.sets.find((x) => x.cards.includes(e.card));
  return s ? `${s.cards.length} of ${GROUP_INFO[s.group].size}` : null;
}

/** One sentence per move, or null for facts that another sentence already covers. */
export function say(e: GameEvent, cast: Cast): string | null {
  const you = (s: number) => s === cast.you;
  const who = (s: number) => (you(s) ? 'You' : cast.names[s] ?? 'Someone');
  const whom = (s: number) => (you(s) ? 'you' : cast.names[s] ?? 'someone');
  const whose = (s: number) => (you(s) ? 'Your' : `${who(s)}'s`);
  const note = cast.notes?.[e.seq];
  switch (e.type) {
    case 'dealt': return `Everyone gets ${cardsWord(e.perPlayer)}.`;
    case 'turnStarted': return `${whose(e.seat)} turn.`;
    case 'drew': return e.count === 0 ? 'There are no cards left to take.' : `${who(e.seat)} took ${cardsWord(e.count)} from the pile.`;
    case 'reshuffled': return 'The pile ran out, so the used cards were shuffled into a new one.';
    case 'banked': {
      if (!e.card) return `${who(e.seat)} put a card in the bank.`;
      const c = card(e.card);
      return `${who(e.seat)} put ${c.kind === 'money' ? `${crore(c.value)} in the bank` : `${cardName(e.card)} in the bank as ${crore(c.value)}`}.`;
    }
    case 'laidProperty': return `${who(e.seat)} put ${cardName(e.card)} in the ${colour(e.group)} set${note ? ` (${note})` : ''}.`;
    case 'movedWild': return `${who(e.seat)} moved a wild property from ${colour(e.from)} to ${colour(e.to)}${note ? ` (${note})` : ''}.`;
    case 'built': return `${who(e.seat)} built a ${e.building}${note ? ` on the ${note} set. Its rent is higher now` : ''}.`;
    case 'movedBuildings': return `${who(e.seat)} moved the house to another set.`;
    case 'playedAction': {
      const c = card(e.cards[0]!);
      const extra = e.cards.length > 1 ? `, doubled${e.cards.length > 2 ? ' twice' : ''}` : '';
      if (e.group) return `${who(e.seat)} played Rent for ${colour(e.group)}${extra}.`;
      const on = e.targets.length === 1 && !(c.kind === 'action' && (c.action === 'chalo' || c.action === 'shagun')) ? ` on ${whom(e.targets[0]!)}` : '';
      return `${who(e.seat)} played ${cardName(e.cards[0]!)}${on}.`;
    }
    case 'charged': return `${who(e.seat)} ${you(e.seat) ? 'owe' : 'owes'} ${whom(e.by)} ${crore(e.amount)}.`;
    case 'nahi': return `${who(e.seat)} said no to ${whom(e.against)}.`;
    case 'cancelled': return `The card does nothing to ${whom(e.seat)}.`;
    case 'accepted': return null;
    case 'paid': {
      if (!e.cards.length) return `${who(e.seat)} ${you(e.seat) ? 'have' : 'has'} nothing to pay with, so ${whom(e.to)} ${you(e.to) ? 'get' : 'gets'} nothing.`;
      const rest = e.total < e.due ? '. That was everything on the table' : e.total > e.due ? `. That is ${e.total - e.due} too much, but no change is given` : '';
      return `${who(e.seat)} paid ${whom(e.to)} ${crore(e.total)}${rest}${e.auto && e.total >= e.due ? '. The table chose the cards' : ''}.`;
    }
    case 'stole': return `${who(e.seat)} took ${cardName(e.card)} from ${whom(e.from)}.`;
    case 'swapped': return `${who(e.seat)} took ${cardName(e.took)} from ${whom(e.with)} and gave ${cardName(e.gave)}.`;
    case 'tookSet': return `${who(e.seat)} took the whole ${colour(e.group)} set from ${whom(e.from)}.`;
    case 'setCompleted': return `${who(e.seat)} completed the ${colour(e.group)} set.`;
    case 'setBroken': return `${whose(e.seat)} ${colour(e.group)} set is no longer complete.`;
    case 'discarded': return `${who(e.seat)} had too many cards and threw away ${list(e.cards.map(cardName))}.`;
    case 'extended': return `${who(e.seat)} took more time.`;
    case 'turnEnded': return e.reason === 'timeout' ? `Time ran out for ${whom(e.seat)}.` : null;
    case 'connection': return e.connected ? `${who(e.seat)} ${you(e.seat) ? 'are' : 'is'} back.` : `${who(e.seat)} lost the connection.`;
    case 'won': return e.by === 'sets' ? `${who(e.seat)} ${you(e.seat) ? 'win' : 'wins'} with complete sets of ${list(e.groups.map(colour))}${e.money ? ` and ${crore(e.money)} in the bank` : ''}.` : `${e.by === 'rounds' ? 'That was the last round' : 'There are no cards left'}. ${who(e.seat)} ${you(e.seat) ? 'have' : 'has'} the best table and ${you(e.seat) ? 'win' : 'wins'}.`;
  }
}

/** Which card is on the table and what it asks of one player, or of all of them. */
export function askOf(p: Pending, view: StateView, target: number | 'all' = view.you): string {
  const you = (s: number | 'all') => s === view.you;
  const name = (s: number) => (you(s) ? 'You' : view.players[s]!.name);
  const by = name(p.source);
  const from = target === 'all' ? 'everyone' : you(target) ? 'you' : name(target);
  const e = p.effect;
  const played = `${by} played ${cardName(p.cards[0]!)}`;
  switch (e.type) {
    case 'charge': {
      const twice = p.cards.length > 1 ? `, doubled${p.cards.length > 2 ? ' twice' : ''}` : '';
      return `${e.group ? `${by} played Rent for ${colour(e.group)}${twice}` : played}. ${target === 'all' ? 'Everyone' : name(target)} ${you(target) ? 'owe' : 'owes'} ${you(p.source) ? 'you ' : ''}${crore(e.amount)}.`;
    }
    case 'kabza': {
      const set = target === 'all' ? undefined : view.players[target]!.sets.find((x) => x.id === e.setId);
      return `${played} to take the whole ${set ? `${colour(set.group)} ` : ''}set from ${from}.`;
    }
    case 'chori': return `${played} to take ${cardName(e.take)} from ${from}.`;
    case 'adlaBadli': return you(target) ? `${by} wants to swap. You give ${cardName(e.take)} and get ${cardName(e.give)}.` : `${by} ${you(p.source) ? 'want' : 'wants'} to swap ${cardName(e.give)} for ${cardName(e.take)} from ${from}.`;
  }
}

/** Why a move is refused. Short enough to read while dragging. */
export const WHY: Record<RejectCode, string> = {
  gameOver: 'The game is over.', notYourTurn: 'It is not your turn.', wrongPhase: 'You cannot do that right now.', noPlaysLeft: 'You have no plays left this turn.',
  cardNotInHand: 'That card is not in your hand.', cardNotYours: 'That card is not yours.', wrongCard: 'That card does not go there.', notBankable: 'Properties cannot go in the bank.',
  illegalGroup: 'That card is a different colour.', illegalTarget: 'There is nothing to take from them.', setIncomplete: 'You need a complete set first.', setComplete: 'That set is already complete.',
  setNotFound: 'That set is no longer there.', cannotBuildHere: 'You cannot build on that set.', noPropertyInGroup: 'You have no property of that colour.', notAwaitingYou: 'That is already settled.',
  duplicateCard: 'You chose the same card twice.', cardHasNoValue: 'That card is worth nothing.', hotelNeedsHouse: 'The hotel needs a house first.', underpay: 'That is not enough yet.',
  overpay: 'That is more than you owe.', wrongDiscardCount: 'Choose the right number of cards.', noExtensionsLeft: 'You already took more time.', nothingExpired: 'There is still time left.', noChange: 'It is already there.',
};

export const ROOM_WHY: Record<RoomError | 'offline', string> = {
  roomNotFound: 'There is no table with that code. Check it with whoever sent it.',
  roomFull: 'That table already has five people.',
  gameRunning: 'They have already started. Wait for the next game.',
  nameTaken: 'Someone at the table has that name. Try another.',
  roomLocked: 'The host has closed that table. Ask them to open it.',
  notHost: 'Only the host can do that.',
  notReady: 'Someone is not ready yet.',
  tooFewPlayers: 'You need at least two players.',
  badRequest: 'That did not work. Try again.',
  sessionExpired: 'Your seat was given up. Join again with the code.',
  tooManyRequests: 'Too fast. Wait a moment.',
  openedElsewhere: 'This seat is open on another screen.',
  serverRestarting: 'The server restarted and this table is gone. Start a new one.',
  offline: 'Cannot reach the table. Check your connection and try again.',
};
