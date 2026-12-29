import { applyAction, createGame, legalActions, nextDeadline, stateHash } from '@sauda/rules';
import { ACTION_NAMES, DEFAULT_RULES, GROUPS, GROUP_INFO, MODES, settleRules,
  type Action, type GameEvent, type GameRecord, type GameState, type Card, type Group, type RulesConfig,
 } from '@sauda/contracts';
import { judge } from './legality.js';
import { cardOf, waits } from './model.js';
import { decide, POLICY_NAMES, type PolicyName } from './policies.js';
import { checkStart, checkStep, wonBy, type WonBy } from './referee.js';
import { Rng } from './rng.js';

export const TURN_CAP = 1000;
/** Turns a game may go on after nobody can win it any more. */
export const DEAD_CAP = 200;
const START = 1_800_000_000_000;

/** Can these cards, with every wild placed freely, make full sets in `need` different groups? */
export function canArrange(cards: readonly Card[], need: number): boolean {
  const have = new Map<Group, number>();
  for (const c of cards) if (c.kind === 'property') have.set(c.group, (have.get(c.group) ?? 0) + 1);
  const pairs = cards.flatMap((c) => (c.kind === 'wild' && !c.any ? [c.groups] : []));
  const any = cards.filter((c) => c.kind === 'wild' && c.any).length;
  const pick = (from: number, chosen: Group[]): boolean => {
    if (chosen.length === need) {
      // One slot per missing card; match two-group wilds to slots, then any-group wilds fill the rest.
      const slots = chosen.flatMap((g) => Array<Group>(Math.max(0, GROUP_INFO[g].size - (have.get(g) ?? 0))).fill(g));
      if (slots.length > pairs.length + any) return false;
      const user = new Map<number, number>();
      const place = (slot: number, tried: Set<number>): boolean => pairs.some((gs, w) => {
        if (!gs.includes(slots[slot]!) || tried.has(w)) return false;
        tried.add(w);
        const old = user.get(w);
        if (old !== undefined && !place(old, tried)) return false;
        user.set(w, slot);
        return true;
      });
      return slots.length - slots.filter((_, i) => place(i, new Set())).length <= any;
    }
    for (let i = from; i <= GROUPS.length - (need - chosen.length); i++) if (pick(i + 1, [...chosen, GROUPS[i]!])) return true;
    return false;
  };
  return pick(0, []);
}

const MOVERS = new Set(['kabza', 'chori', 'adlaBadli', 'vasooli', 'shagun']);

/**
 * A position nobody can ever win: both piles are empty and no player has the sets however they
 * arrange their own wilds. `empty`: every hand is empty too. `held`: some hands still hold cards,
 * but none that could lay or move a property (money, nahi, makan, hotel, do guna, or a chalo that
 * can only draw itself back). Wilds move one at a time and freely, so every arrangement can be reached.
 */
export type Dead = 'empty' | 'held';
export function deadPosition(s: GameState): Dead | null {
  if (s.phase === 'over' || s.pending || s.drawPile.length || s.discard.length) return null;
  for (const p of s.players) for (const id of p.hand) {
    const c = cardOf(id);
    if (c.kind === 'property' || c.kind === 'wild' || c.kind === 'rent' || (c.kind === 'action' && MOVERS.has(c.action))) return null;
  }
  const money = (p: GameState['players'][number]): number => [...p.bank, ...p.hand].reduce((n, id) => n + cardOf(id).value, 0);
  const winnable = s.players.some((p) => money(p) >= s.config.moneyToWin && canArrange(p.sets.flatMap((x) => x.cards.map(cardOf)), s.config.setsToWin));
  return winnable ? null : s.players.every((p) => p.hand.length === 0) ? 'empty' : 'held';
}

export interface GameOptions {
  seed: string;
  players: number;
  /** Same policy for every seat, or null for a mixed table. */
  table: PolicyName | null;
  config?: Partial<RulesConfig>;
  /** Freeze every state and compare a copy of it: slow, so sampled. */
  deep?: boolean;
}
export interface GameResult {
  seed: string; players: number; table: PolicyName | 'mixed'; winner: number | null; winnerPolicy: PolicyName | null;
  /** The table reached a position nobody can win with sets (rulings R15). */
  dead: Dead | null;
  /** How the winner won. */
  by: WonBy | null;
  /** Nobody could win, the tiebreaker was on, and still no decision came. */
  stalled: boolean;
  turns: number; steps: number; problems: string[]; threw: boolean; record: GameRecord; counts: Record<string, number>;
}

export function deepFreeze<T>(x: T): T {
  if (x !== null && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

/** Rules other than the shipped ones, for `--rules varied`. */
export function variedRules(seed: string): Partial<RulesConfig> {
  const r = new Rng(`${seed}/rules`);
  return {
    stuckGame: r.pick(['tiebreak', 'none'] as const), winCheck: r.pick(['immediate', 'ownTurnOnly'] as const), setsToWin: r.pick([1, 2, 3, 3, 4]), moneyToWin: r.pick([0, 0, 5, 10, 20, 30]),
    allowOverpay: r.chance(0.5), anyWildPays: r.chance(0.5), extensions: r.int(3),
  };
}

/** A random mix of every table option in rulings E, on top of the flags above. */
export function mixedOptions(seed: string): Partial<RulesConfig> {
  const r = new Rng(`${seed}/options`);
  const between = (a: number, b: number): number => a + r.int(b - a + 1);
  return settleRules({
    ...DEFAULT_RULES, ...variedRules(seed), stuckGame: r.chance(0.8) ? 'tiebreak' : 'none', setsToWin: between(1, 5), decks: between(1, 3),
    without: r.chance(0.5) ? [] : ACTION_NAMES.filter(() => r.chance(0.25)), startHand: between(3, 10), drawPerTurn: between(1, 5),
    playsPerTurn: between(1, 6), handLimit: between(5, 12), openHands: r.chance(0.5), closedBanks: r.chance(0.5),
    roundLimit: r.chance(0.5) ? 0 : between(1, 50), turnSeconds: between(10, 90), nahiSeconds: between(3, 20),
  });
}
export function rulesFor(name: string, seed: string): Partial<RulesConfig> {
  if (name === 'default') return {};
  if (name === 'varied') return variedRules(seed);
  if (name === 'options') return mixedOptions(seed);
  const mode = MODES.find((m) => m.id === name);
  if (!mode) throw new Error(`no rules called ${name}`);
  return mode.rules as Partial<RulesConfig>;
}

export function playGame(o: GameOptions): GameResult {
  const rng = new Rng(o.seed);
  const config = { ...DEFAULT_RULES, ...o.config };
  const people = Array.from({ length: o.players }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
  // Dealt to people, not seats, and people are seated by the engine; so no seat gets a better policy.
  const policy = new Map(people.map((p) => [p.id, o.table ?? rng.pick(POLICY_NAMES)] as const));
  const record: GameRecord = { seed: o.seed, startedAt: START, config, players: people, actions: [], finalHash: '' };
  const problems: string[] = [];
  const counts: Record<string, number> = {};
  let now = START;
  let state: GameState | null = null;
  let threw = false;
  let dead: Dead | null = null;
  let deadAt = 0;
  let stalled = false;
  const step = (action: Action): void => {
    const prev = state!;
    const verdict = judge(prev, action, now);
    record.actions.push({ at: now, action });
    const copy = o.deep ? JSON.stringify(prev) : null;
    if (o.deep) { deepFreeze(prev); deepFreeze(action); }
    const r = applyAction(prev, action, { now });
    if (copy !== null && JSON.stringify(prev) !== copy) problems.push('input: the state passed in was changed');
    if (!r.ok) { problems.push(`rejected: ${JSON.stringify(action)} gave ${r.code}${r.detail ? ` (${r.detail})` : ''}; referee ${verdict ? 'agrees, so legalActions or the clock is wrong' : 'says legal'}`); return; }
    if (verdict) problems.push(`accepted: ${JSON.stringify(action)}, but the documents say ${verdict.join(' or ')}`);
    for (const m of checkStep(prev, action, now, r.state, r.events)) problems.push(m);
    for (const e of r.events as GameEvent[]) counts[e.type] = (counts[e.type] ?? 0) + 1;
    counts[`do:${action.type}`] = (counts[`do:${action.type}`] ?? 0) + 1;
    state = r.state;
  };
  try {
    state = createGame({ seed: o.seed, players: people, config, now });
    problems.push(...checkStart(state, people, now));
    while (!problems.length && state.phase !== 'over' && state.turn.number <= TURN_CAP) {
      const s: GameState = state;
      if (!dead && s.phase === 'awaitDraw') { dead = deadPosition(s); deadAt = s.turn.number; }
      if (dead && (config.stuckGame === 'none' || (stalled = s.turn.number > deadAt + DEAD_CAP))) break;
      const waiting = waits(s);
      const due = Math.max(now, Math.min(...waiting.map((w) => w.until)));
      const told = nextDeadline(s);
      if (told === null || Math.max(now, told) !== due) { problems.push(`clock: nextDeadline says ${told}, wanted ${due}`); break; }
      const names = s.players.map((p) => policy.get(p.id)!);
      // Chaos seats come and go.
      const flaky = s.players.filter((p, i) => names[i] === 'chaos' && rng.chance(p.connected ? 0.02 : 0.06));
      if (flaky.length) { const p = rng.pick(flaky); step({ type: 'connection', seat: p.seat, connected: !p.connected }); continue; }
      const seat = rng.pick(waiting).seat;
      const away = !s.players[seat]!.connected;
      const stall = away || (names[seat] === 'chaos' && rng.chance(0.1));
      const at = now + 200 + rng.int(1800);
      if (stall || at >= due) {
        now = due + (rng.chance(0.2) ? rng.int(3000) : 0); // servers fire late now and then
        step({ type: 'timeout' });
        continue;
      }
      now = at;
      step(decide(names[seat]!, s, seat, rng, legalActions));
    }
    if (!problems.length && !dead && state.phase !== 'over') problems.push(`endless: no winner after ${TURN_CAP} turns`);
    if (state.phase === 'over' && nextDeadline(state) !== null) problems.push('clock: a deadline after the end');
    if (o.deep || problems.length || dead) record.finalHash = stateHash(state); // slow, so only where it is used
  } catch (e) {
    threw = true;
    problems.push(`threw: ${e instanceof Error ? e.stack?.split('\n').slice(0, 4).join(' | ') : String(e)}`);
  }
  const winner = state?.winner ?? null;
  return {
    seed: o.seed, players: o.players, table: o.table ?? 'mixed', winner, by: state ? wonBy(state) : null, stalled,
    winnerPolicy: winner === null || !state ? null : policy.get(state.players[winner]!.id) ?? null,
    dead, turns: state?.turn.number ?? 0, steps: record.actions.length, problems, threw, record, counts,
  };
}
