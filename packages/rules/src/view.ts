import type { GameEvent, GameState, RulesConfig, StateView } from '@sauda/contracts';

/** The only place a state is cut down for one player. No other hand, no pile order, no seed, no generator. */
export function viewFor(state: GameState, seat: number): StateView {
  const over = state.phase === 'over';
  const { openHands, closedBanks } = state.config;
  return {
    version: state.version,
    you: seat,
    hand: state.players[seat]!.hand,
    config: state.config,
    players: state.players.map(({ hand, bank, id: _id, ...open }) => ({
      ...open,
      handCount: hand.length,
      hand: openHands ? hand : null,
      bankCount: bank.length,
      bank: closedBanks && !over && open.seat !== seat ? [] : bank,
    })),
    turn: state.turn,
    phase: state.phase,
    pending: state.pending,
    drawCount: state.drawPile.length,
    discardCount: state.discard.length,
    discardTop: state.discard.at(-1) ?? null,
    winner: state.winner,
    reveal: over ? { seed: state.seed, hands: state.players.map((p) => p.hand) } : null,
  };
}

/** The event log as one player may see it. Payments stay public even with closed banks: cards change hands in the open. */
export const eventsFor = (events: readonly GameEvent[], seat: number, { openHands, closedBanks }: Pick<RulesConfig, 'openHands' | 'closedBanks'>): GameEvent[] =>
  events.map((e) => {
    if (e.type === 'drew' && e.seat !== seat && !openHands) return { ...e, cards: [] };
    // With open hands everyone saw which card left the hand.
    if (e.type === 'banked' && e.seat !== seat && closedBanks && !openHands) return { ...e, card: null };
    return e;
  });

/**
 * A stand-in state for one player's screen, so the client can ask legalActions, rentFor and
 * suggestPayment about its own seat. Hidden cards are absent, not guessed. Never apply actions to it.
 */
export const stateFromView = (view: StateView): GameState => ({
  version: view.version,
  seed: 'hidden',
  rng: '',
  config: view.config,
  players: view.players.map(({ handCount: _h, bankCount: _b, hand, ...p }) => ({ ...p, id: `seat-${p.seat}`, hand: p.seat === view.you ? view.hand : hand ?? [] })),
  turn: view.turn,
  phase: view.phase,
  pending: view.pending,
  drawPile: [],
  discard: view.discardTop ? [view.discardTop] : [],
  nextSetId: 1,
  winner: view.winner,
  log: [],
});
