import { expect } from 'vitest';
import { type GameState, type RoomSettings, type StateView } from '@sauda/contracts';
import { applyAction, checkInvariants, createGame, stateHash, viewFor } from '@sauda/rules';
import type { RecordResponse } from '@sauda/contracts';
import { autoplay, begin, Client, dice, serve, sleep, table, until } from './helper.js';

const CARD = /"((?:prop|wild|rent|act|action|money|cash)-[^"]+)"/g;
export const cardsIn = (value: unknown) => [...JSON.stringify(value).matchAll(CARD)].map((m) => m[1]!);

/** Every state the game passed through, by version, worked out from the record alone. */
export function truth({ record }: RecordResponse): GameState[] {
  const states = [createGame({ seed: record.seed, players: record.players, config: record.config, now: record.startedAt })];
  for (const { at, action } of record.actions) {
    const next = applyAction(states.at(-1)!, action, { now: at });
    if (!next.ok) throw new Error(next.code);
    if (states.length % 10 === 0) expect(checkInvariants(next.state)).toEqual([]);
    states.push(next.state);
  }
  return states;
}

export function checkSecrets(client: Client, all: Client[], states: GameState[], seed: string): number {
  let checked = 0;
  for (const { text } of client.heard) {
    for (const other of all) expect(text.includes(other.playerId)).toBe(false);
    expect(text.includes('drawPile') || text.includes('"rng"')).toBe(false);
  }
  for (const { stateView: view, events } of client.updates) {
    const state = states[view.version]!;
    expect(view).toEqual(JSON.parse(JSON.stringify(viewFor(state, view.you))) as StateView);
    const { openHands, closedBanks } = state.config;
    // With open hands everyone saw which card went into the bank.
    for (const e of events) {
      if (e.type === 'drew' && e.seat !== view.you && !openHands) expect(e.cards).toEqual([]);
      if (e.type === 'banked' && e.seat !== view.you && closedBanks && !openHands) expect(e.card).toBeNull();
    }
    if (state.phase === 'over') continue;
    expect(JSON.stringify([view, events]).includes(seed)).toBe(false);
    const hidden = new Set([
      ...state.players.filter((p) => p.seat !== view.you).flatMap((p) => [...(openHands ? [] : p.hand), ...(closedBanks ? p.bank : [])]),
      ...state.drawPile, ...state.discard.slice(0, -1),
    ]);
    // A card still named by the charge it caused is public, though it already lies in the discard pile.
    for (const id of view.pending?.cards ?? []) hidden.delete(id);
    expect(cardsIn(view).filter((id) => hidden.has(id))).toEqual([]);
    checked += hidden.size;
  }
  return checked;
}

/** Five clients, a win, a rematch, and then every message anyone received held against the truth. */
export async function wholeGame(n: number, settings: Partial<RoomSettings>): Promise<void> {
  const { url } = await serve({ reactionHoldMs: 20, intentsPerSecond: 1000, newSeed: () => `whole-game-${n}` });
  const clients = await table(url, ['Asha', 'Bilal', 'Chitra', 'Dev', 'Esha']);
  await begin(clients, settings);
  expect(cardsIn(clients[0]!.view!.hand)).toHaveLength(clients[0]!.view!.config.startHand); // the pattern above does match card ids

  let dropped: Client | null = null;
  const plays = clients.map((c, i) => {
    const roll = dice(n * 100 + i);
    const start = () => autoplay(c, roll, (action) => {
      if (dropped || action.type !== 'pay') return true;
      dropped = c;
      const seq = c.lastSeq;
      const before = c.updates.length;
      c.socket.disconnect();
      void sleep(60).then(async () => {
        c.onUpdate = null;
        await c.connect(seq);
        await until('the payment to come back', () => c.updates.length > before);
        const back = c.updates[before]!;
        expect(back.events[0]!.seq).toBe(seq + 1);
        expect(back.stateView.pending!.targets.find((t) => t.seat === back.stateView.you)!.status).toBe('paying');
        start();
      });
      return false;
    });
    return start;
  });
  for (const start of plays) start();
  await until('a win', () => clients.every((c) => c.room!.status === 'finished'), 100_000);
  expect(dropped).not.toBeNull();

  const answers = await Promise.all(clients.map((c) => c.fetchRecord()));
  for (const c of clients) c.onUpdate = null;
  const heard = clients.map((c) => [c.heard.length, c.updates.length] as const);
  // The same people again: a new game, whose record replaces the old one only when it is over.
  clients[0]!.lobby({ type: 'rematch' });
  await until('game two', () => clients.every((c) => c.room!.gameNumber === 2 && c.view!.phase !== 'over'));
  expect((await clients[1]!.fetchRecord()).gameNumber).toBe(1);
  // Checking takes seconds of solid work, long enough to miss a ping, so it comes after the last message.
  for (const [i, c] of clients.entries()) {
    c.socket.disconnect();
    c.heard = c.heard.slice(0, heard[i]![0]);
    c.updates = c.updates.slice(0, heard[i]![1]);
  }

  const states = truth(answers[0]!);
  const last = states.at(-1)!;
  expect(last.winner).not.toBeNull();
  expect(stateHash(last)).toBe(answers[0]!.record.finalHash);
  expect(last.players.map((p) => p.id).toSorted()).toEqual([1, 2, 3, 4, 5].map((i) => `player-${i}`));

  for (const [i, c] of clients.entries()) {
    const { version, you } = c.updates.at(-1)!.stateView;
    expect(version).toBe(last.version);
    expect(answers[i]!.seat).toBe(you);
    expect(answers[i]!.pairs).toHaveLength(4);
    expect(checkSecrets(c, clients, states, `whole-game-${n}`)).toBeGreaterThan(1000);
    expect(JSON.stringify(answers[i])).not.toMatch(/device-of/);
    // Two people can pay at once, and the first payment can end the game. Nothing else may be refused.
    expect(c.replies.filter((r) => r.type === 'reject' && r.code !== 'gameOver')).toEqual([]);
    // Nothing was missed or repeated, drop included.
    const seqs = c.updates.flatMap((u) => u.events.map((e) => e.seq));
    expect(seqs).toEqual(last.log.map((e) => e.seq));
  }
  // Both sides of a pair hold the same key, and no two pairs share one.
  const keys = answers.flatMap((a) => a.pairs.map((p) => p.key));
  expect(new Set(keys).size).toBe(10);
  for (const a of answers) for (const p of a.pairs) {
    expect(answers.find((b) => b.seat === p.seat)!.pairs.find((q) => q.seat === a.seat)!.key).toBe(p.key);
  }
}
