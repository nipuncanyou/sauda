import {
  HOTEL_RENT, HOUSE_RENT,
  card, GROUP_INFO, GROUPS,
  type CardId, type Group, type PlayerAction, type RejectCode, type StateView,
} from '@sauda/contracts';
import { applyAction, legalActions, rentFor, stateFromView } from '@sauda/rules';
import { cardName, colour, crore, WHY } from './words.js';

/**
 * Turning a card into a move. The list of legal moves comes from the engine; this file only narrows
 * it, one question at a time, until a single move is left.
 */

export type Facet = 'group' | 'setId' | 'give' | 'target' | 'take' | 'doubles' | 'toSet';
export interface Flow { card: CardId | null; type: PlayerAction['type']; picks: Partial<Record<Facet, string>>; asked: Facet[] }

const ORDER: Partial<Record<PlayerAction['type'], Facet[]>> = {
  layProperty: ['group'], moveWild: ['group'], build: ['setId'], moveBuildings: ['toSet'],
  rent: ['group', 'target', 'doubles'], vasooli: ['target'], kabza: ['target', 'setId'],
  chori: ['target', 'take'], adlaBadli: ['give', 'target', 'take'],
};

/** The value of one question in one move. Two doubling cards are the same, so only their number counts. */
function valueOf(a: PlayerAction, f: Facet): string | null {
  const v = (a as Record<string, unknown>)[f];
  if (f === 'doubles') return String((v as unknown[]).length);
  return v === null || v === undefined ? null : String(v);
}
const cardOf = (a: PlayerAction): CardId | null => ('card' in a ? a.card : null);

export const legalFor = (view: StateView): PlayerAction[] => legalActions(stateFromView(view), view.you);

export const movesOf = (legal: readonly PlayerAction[], flow: Flow): PlayerAction[] =>
  legal.filter((a) => a.type === flow.type && cardOf(a) === flow.card
    && (Object.entries(flow.picks) as [Facet, string][]).every(([f, v]) => valueOf(a, f) === v));

export type Step =
  | { kind: 'ask'; facet: Facet; values: string[] }
  | { kind: 'confirm'; action: PlayerAction }
  | { kind: 'go'; action: PlayerAction }
  | { kind: 'gone' };

/** The next question, or the move. A question with one answer is not asked. */
export function nextStep(flow: Flow, legal: readonly PlayerAction[], view: StateView): Step {
  let moves = movesOf(legal, flow);
  if (!moves.length) return { kind: 'gone' };
  for (const facet of ORDER[flow.type] ?? []) {
    if (flow.picks[facet] !== undefined) continue;
    const values = [...new Set(moves.map((a) => valueOf(a, facet)).filter((v) => v !== null))];
    if (values.length > 1) return { kind: 'ask', facet, values };
    if (values.length) moves = moves.filter((a) => valueOf(a, facet) === values[0]);
  }
  const action = moves[0]!;
  return { kind: needsConfirm(action, view) ? 'confirm' : 'go', action };
}

const setOf = (view: StateView, seat: number, id: CardId) => view.players[seat]!.sets.find((s) => s.cards.includes(id));

/** Only what takes from a friend, names an amount, or breaks a set of your own. */
export function needsConfirm(a: PlayerAction, view: StateView): boolean {
  if (a.type === 'rent' || a.type === 'kabza' || a.type === 'chori' || a.type === 'adlaBadli') return true;
  if (a.type !== 'moveWild') return false;
  const set = setOf(view, view.you, a.card);
  return !!set && set.cards.length === GROUP_INFO[set.group].size;
}

/** What each charged player will owe. The engine exports the rent but not the doubling, so that is here. */
export const chargeOf = (view: StateView, group: Group, doubles: number): number =>
  rentFor(stateFromView(view), view.you, group) * 2 ** doubles;

export function confirmLine(a: PlayerAction, view: StateView): { line: string; yes: string } {
  const name = (s: number) => view.players[s]!.name;
  switch (a.type) {
    case 'rent': {
      const amount = crore(chargeOf(view, a.group, a.doubles.length));
      const others = view.players.length - 1;
      const who = a.target !== null ? `${name(a.target)} pays` : others > 1 ? `All ${others} other players pay` : `${name(view.players.findIndex((p) => p.seat !== view.you))} pays`;
      return { line: `Rent for ${colour(a.group)}${a.doubles.length ? ', doubled' : ''}. ${who} you ${amount}${a.target === null && others > 1 ? ' each' : ''}.`, yes: `Ask for ${amount}` };
    }
    case 'kabza': {
      const set = view.players[a.target]!.sets.find((s) => s.id === a.setId)!;
      return { line: `Take the whole ${colour(set.group)} set from ${name(a.target)}?`, yes: 'Take the set' };
    }
    case 'chori': return { line: `Take ${cardName(a.take)} from ${name(a.target)}?`, yes: 'Take it' };
    case 'adlaBadli': return { line: `Give ${cardName(a.give)} to ${name(a.target)} and take ${cardName(a.take)}?`, yes: 'Swap them' };
    case 'moveWild': return { line: `Your ${colour(setOf(view, view.you, a.card)!.group)} set will no longer be complete. Move the card?`, yes: 'Move it' };
    default: return { line: '', yes: 'Play' };
  }
}

/** The engine's reason for refusing a move. A dry run: the result is thrown away. */
export function refusal(view: StateView, action: PlayerAction): RejectCode | null {
  const r = applyAction(stateFromView(view), action, { now: 0 });
  return r.ok ? null : r.code;
}

export type Place = { at: 'bank' } | { at: 'set'; group: Group; setId: string } | { at: 'sets' } | { at: 'middle' } | { at: 'seat'; seat: number };

/** What dropping this card here would start, or why not. */
export function dropOn(place: Place, id: CardId, legal: readonly PlayerAction[], view: StateView): { flow: Flow } | { why: string } {
  const c = card(id);
  const flow = (type: PlayerAction['type'], picks: Flow['picks'] = {}): Flow => ({ card: id, type, picks, asked: [] });
  const ok = (f: Flow) => movesOf(legal, f).length > 0;
  const seat = view.you;
  const why = (a: PlayerAction) => ({ why: WHY[refusal(view, a) ?? 'wrongPhase'] });
  if (view.turn.seat !== seat) return { why: WHY.notYourTurn };
  if (view.phase === 'awaitDraw') return { why: `Take your ${view.config.drawPerTurn} cards from the pile first.` };
  if (view.phase !== 'action') return { why: WHY.wrongPhase };
  switch (place.at) {
    case 'bank': {
      const f = flow('bank');
      return ok(f) ? { flow: f } : why({ type: 'bank', seat, card: id });
    }
    case 'set':
    case 'sets': {
      const on = place.at === 'set' ? place : null;
      if (c.kind === 'property' || c.kind === 'wild') {
        const f = flow('layProperty', on ? { group: on.group } : {});
        if (ok(f)) return { flow: f };
        return why({ type: 'layProperty', seat, card: id, group: on?.group ?? c.kind === 'property' ? (on?.group ?? (c as { group: Group }).group) : GROUPS[0]! });
      }
      if (c.kind === 'action' && (c.action === 'makan' || c.action === 'hotel')) {
        const f = flow('build', on ? { setId: on.setId } : {});
        if (ok(f)) return { flow: f };
        const first = on?.setId ?? view.players[seat]!.sets[0]?.id;
        return first ? why({ type: 'build', seat, card: id, setId: first }) : { why: 'You need a complete set first.' };
      }
      return { why: c.kind === 'money' ? 'Money goes in the bank.' : 'Play this card in the middle.' };
    }
    case 'middle':
    case 'seat': {
      const target = place.at === 'seat' ? { target: String(place.seat) } : {};
      if (c.kind === 'money') return { why: 'Money only goes in the bank.' };
      if (c.kind === 'property' || c.kind === 'wild') return { why: 'Put it with your own sets.' };
      if (c.kind === 'rent') {
        const f = flow('rent', c.any ? target : {});
        if (ok(f)) return { flow: f };
        return why({ type: 'rent', seat, card: id, group: c.groups[0]!, doubles: [], target: c.any ? (seat + 1) % view.players.length : null });
      }
      if (c.action === 'nahi') return { why: 'Keep it. You can use it when someone plays a card against you.' };
      if (c.action === 'doGuna') return { why: 'Play a rent card first. You will then be asked about doubling it.' };
      if (c.action === 'makan' || c.action === 'hotel') return dropOn({ at: 'sets' }, id, legal, view);
      const aimed = c.action === 'vasooli' || c.action === 'kabza' || c.action === 'chori' || c.action === 'adlaBadli';
      const f = flow(c.action, aimed ? target : {});
      if (ok(f)) return { flow: f };
      if (view.turn.playsUsed >= view.config.playsPerTurn) return { why: WHY.noPlaysLeft };
      return { why: c.action === 'kabza' ? 'No other player has a complete set.' : c.action === 'adlaBadli' ? 'There is nothing to swap yet.' : 'There is nothing to take yet.' };
    }
  }
}

/** One of the two things a card can do. `flow` is null when it cannot do it now, and `line` then says why. */
export interface Use { label: string; line: string; flow: Flow | null }

/** What playing this card would do, said before it is done. */
function willDo(id: CardId, legal: readonly PlayerAction[], view: StateView): string {
  const c = card(id);
  const others = view.players.filter((p) => p.seat !== view.you);
  const everyone = others.length > 1 ? 'Every other player pays' : `${others[0]!.name} pays`;
  const anyone = others.length > 1 ? 'One player you choose pays' : `${others[0]!.name} pays`;
  switch (c.kind) {
    case 'money': return '';
    case 'property': {
      const { size, rent } = GROUP_INFO[c.group];
      const joins = view.players[view.you]!.sets.filter((s) => s.group === c.group && s.cards.length < size).toSorted((a, b) => b.cards.length - a.cards.length)[0];
      const have = (joins?.cards.length ?? 0) + 1;
      // A house or hotel left on a broken set earns again once it is whole.
      const built = have === size ? (joins?.house ? HOUSE_RENT : 0) + (joins?.hotel ? HOTEL_RENT : 0) : 0;
      const now = `Its rent ${have > 1 ? 'becomes' : 'is'} ${crore(rent[have - 1]! + built)}.`;
      return have === size ? `Completes your ${colour(c.group)} set. ${now}` : `${have > 1 ? 'Joins' : 'Starts'} your ${colour(c.group)} set (${have} of ${size}). ${now}`;
    }
    case 'wild': return c.any ? 'You choose which colour it counts as.' : `You choose ${c.groups.map(colour).join(' or ')}.`;
    case 'rent': {
      const groups = [...new Set(legal.flatMap((a) => (a.type === 'rent' && a.card === id ? [a.group] : [])))];
      const most = Math.max(...groups.map((g) => chargeOf(view, g, 0)));
      return `${c.any ? anyone : everyone} you ${groups.length > 1 ? 'up to ' : ''}${crore(most)}${groups.length === 1 ? ` for ${colour(groups[0]!)}` : ''}.`;
    }
    case 'action': switch (c.action) {
      case 'shagun': return `${everyone} you 2 crore.`;
      case 'vasooli': return `${anyone} you 5 crore.`;
      case 'chalo': return 'You take 2 more cards now.';
      case 'kabza': return 'You choose which complete set to take.';
      case 'chori': return 'You choose which property to take.';
      case 'adlaBadli': return 'You choose which two properties to swap.';
      case 'makan': return 'Adds 3 crore to the rent of a complete set.';
      case 'hotel': return 'Adds 4 crore to the rent of a set with a house.';
      default: return '';
    }
  }
}

/** Both uses of a card in your hand, always both, so a player learns what a card can never do as well. */
export function usesFor(id: CardId, legal: readonly PlayerAction[], view: StateView): { play: Use; bank: Use } {
  const c = card(id);
  const lays = c.kind === 'property' || c.kind === 'wild';
  const play = dropOn(lays ? { at: 'sets' } : { at: 'middle' }, id, legal, view);
  const bank = dropOn({ at: 'bank' }, id, legal, view);
  return {
    play: { label: lays ? 'Put it on the table' : 'Play this card', ...('flow' in play ? { flow: play.flow, line: willDo(id, legal, view) } : { flow: null, line: play.why }) },
    bank: { label: 'Put it in the bank', ...('flow' in bank ? { flow: bank.flow, line: `+${crore(c.value)}` } : { flow: null, line: bank.why }) },
  };
}
