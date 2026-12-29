import 'fake-indexeddb/auto';
import { applyAction, createGame, fullGroups, legalActions, replay, stateFromView, stateHash, viewFor } from '@sauda/rules';
import { card, DEFAULT_RULES, MODES } from '@sauda/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { dropOn, legalFor, movesOf, nextStep, usesFor, type Flow } from '../src/game/flow.js';
import { changes, modeOf, modeRules } from '../src/game/modes.js';
import { say } from '../src/game/words.js';
import { lifetimeOf, statsOf, tableValue } from '../src/stats/compute.js';
import { archive, savedGames, wipe } from '../src/stats/store.js';
import { dealLesson, lessonAllows, lessonAt, lessonBot } from '../src/table/lesson.js';
import { finish, simulate } from './sim.js';

beforeAll(() => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });
});

/** Every action a flow can end in, by answering its questions in every way. */
function reach(flow: Flow, legal: ReturnType<typeof legalFor>, view: Parameters<typeof legalFor>[0], out: Set<string>) {
  const step = nextStep(flow, legal, view);
  if (step.kind === 'ask') for (const v of step.values) reach({ ...flow, picks: { ...flow.picks, [step.facet]: v }, asked: [...flow.asked, step.facet] }, legal, view, out);
  else if (step.kind !== 'gone') out.add(JSON.stringify(step.action));
}

describe('choosing a move', () => {
  it('reaches every legal card play from the card, and nothing else', () => {
    for (const mode of ['classic', 'bada']) {
      let turns = 0;
      for (const { view } of simulate(`flow-${mode}`, 4, MODES.find((m) => m.id === mode)!.rules)) {
        if (view.turn.seat !== 0 || view.phase !== 'action') continue;
        if (++turns > 40) break;
        const legal = legalFor(view);
        const all = new Set(legal.map((a) => JSON.stringify(a)));
        for (const id of view.hand) {
          const out = new Set<string>();
          const uses = usesFor(id, legal, view);
          for (const u of [uses.play, uses.bank]) {
            expect(u.line).toMatch(/^(\+\d+ crore|[A-Z].*\.)$/);
            if (u.flow) reach(u.flow, legal, view, out);
          }
          for (const a of out) expect(all.has(a)).toBe(true);
          const wanted = legal.filter((a) => 'card' in a && a.card === id && !['pay', 'discard', 'moveWild'].includes(a.type));
          expect(out.size, `${id} ${JSON.stringify(wanted.filter((a) => !out.has(JSON.stringify(a))).slice(0, 2))}`).toBe(new Set(wanted.map((a) => JSON.stringify(a))).size);
        }
      }
      expect(turns).toBeGreaterThan(5);
    }
  });

  it('explains every refused drop in a short sentence', () => {
    for (const { view } of simulate('drops', 4)) {
      if (view.phase === 'over') continue;
      const legal = legalFor(view);
      for (const id of view.hand) for (const place of [{ at: 'bank' }, { at: 'sets' }, { at: 'middle' }, { at: 'seat', seat: 1 }] as const) {
        const r = dropOn(place, id, legal, view);
        if ('why' in r) expect(r.why, r.why).toMatch(/^[A-Z].{4,70}$/);
        else expect(movesOf(legal, r.flow).length).toBeGreaterThan(0);
      }
    }
  });
});

describe('words', () => {
  it('says every event plainly', () => {
    const cast = { you: 0, names: ['Nipun', 'Meher', 'Kabir', 'Tara', 'Farhan'] };
    for (const mode of MODES) for (const e of finish(`words-${mode.id}`, 5, mode.rules).last.state.log) {
      const s = say(e, cast);
      if (s) expect(s).not.toMatch(/undefined|null|NaN|!|\u2014|\bprop-|\bact-|kiraya|nahi|jugaad|guna|chori|kabza|vasooli|shagun/i);
    }
  });
});

describe('modes', () => {
  it('knows each ready-made table and names what differs', () => {
    for (const m of MODES) {
      expect(modeOf(modeRules(m.id) as never)?.id).toBe(m.id);
      expect(changes(modeRules(m.id) as never).length > 0).toBe(m.id !== 'classic');
    }
    expect(modeOf({ ...DEFAULT_RULES, handLimit: 9 })).toBeFalsy();
  });
});

describe('stats', () => {
  const games = Array.from({ length: 12 }, (_, i) => {
    const { record, last } = finish(`stats-${i}`, 2 + (i % 4), MODES[i % MODES.length]!.rules);
    return { game: { record, you: 0, players: record.players.map((p) => ({ key: p.id, name: p.name })) }, last };
  });
  it('replays to the exact final table', () => {
    for (const { game, last } of games) {
      expect(stateHash(replay(game.record))).toBe(game.record.finalHash);
      const s = statsOf(game);
      expect(s.winner).toBe(last.state.winner);
      s.players.forEach((p, i) => {
        expect(p.heldSets).toEqual(fullGroups(last.state.players[i]!));
        expect(p.heldValue).toBe(tableValue(last.state.players[i]!));
      });
      expect(s.players.reduce((n, p) => n + p.rentPaid, 0)).toBe(s.players.reduce((n, p) => n + p.rentCollected, 0));
      expect(s.players.map((p) => p.place).sort()).toEqual(s.players.map((_, i) => i + 1));
      expect(s.players[s.winner]!.place).toBe(1);
    }
  });
  it('adds up head to head', () => {
    const l = lifetimeOf(games.map((g) => g.game));
    expect(l.games).toBe(12);
    expect(l.wins).toBe(games.filter((g) => g.last.state.winner === 0).length);
    const meher = l.pairs.find((p) => p.key === 'player-1')!;
    expect(meher.games).toBe(12);
    expect(meher.wins).toBe(l.wins);
    expect(meher.took).toBe(games.flatMap((g) => g.last.state.log).reduce((n, e) => n + (e.type === 'paid' && e.seat === 1 && e.to === 0 ? e.total : 0), 0));
  });
  it('counts games against the computer without making it a rival', () => {
    const mixed = games.map(({ game }) => ({ ...game, players: game.players.map((p, i) => (i % 2 ? { ...p, key: `bot:${p.name.toLowerCase()}` } : p)) }));
    const l = lifetimeOf(mixed);
    expect(l.games).toBe(12);
    expect(l.wins).toBe(lifetimeOf(games.map((g) => g.game)).wins);
    expect(l.pairs.length).toBeGreaterThan(0);
    expect(l.pairs.some((p) => p.key.startsWith('bot:'))).toBe(false);
    const alone = lifetimeOf(games.map(({ game }) => ({ ...game, players: game.players.map((p, i) => (i ? { ...p, key: `bot:${p.name}` } : p)) })));
    expect(alone).toMatchObject({ games: 12, pairs: [], nemesis: null });
  });
  it('keeps games in the browser until told to forget', async () => {
    for (const g of games.slice(0, 3)) await archive(g.game, true);
    await archive(games[0]!.game, true);
    const kept = await savedGames();
    expect(kept.length).toBe(3);
    expect(lifetimeOf(kept.map((k) => k.game)).games).toBe(3);
    await wipe();
    expect(await savedGames()).toEqual([]);
  });
});

it('the tutorial can be followed to a win, and only by its own path', () => {
  const people = [{ id: 'you', name: 'You' }, { id: 'meher', name: 'Meher' }];
  let state = createGame({ seed: 'a', players: people, config: { ...DEFAULT_RULES }, now: 1 });
  for (let i = 0; state.players[0]!.id !== 'you'; i++) state = createGame({ seed: `a${i}`, players: people, config: { ...DEFAULT_RULES }, now: 1 });
  dealLesson(state, 0);
  const cards = [...state.drawPile, ...state.players.flatMap((p) => [...p.hand, ...p.bank, ...p.sets.flatMap((s) => s.cards)])];
  expect(new Set(cards).size).toBe(cards.length);
  expect(cards.length).toBe(106);
  const seen: string[] = [];
  for (let now = 2; state.phase !== 'over' && now < 60; now++) {
    const view = viewFor(state, 0);
    const at = lessonAt(view);
    if (seen.at(-1) !== at) seen.push(at);
    const mine = legalActions(state, 0).find((a) => lessonAllows(view, a.type === 'pay' ? { ...a, cards: ['cash-02-01'] } : a));
    const action = mine ?? lessonBot(state, 1);
    expect(action, at).toBeTruthy();
    const r = applyAction(state, action!, { now });
    if (!r.ok) throw new Error(`${at}: ${r.code}`);
    state = r.state;
  }
  expect(state.winner).toBe(0);
  expect(seen).toEqual(['draw', 'property', 'money', 'rent', 'watch', 'end', 'watch', 'letGo', 'pay', 'watch', 'sayNo', 'watch', 'drawAgain', 'win']);
});

it('bots only make legal moves and see only their own hand', () => {
  for (const { state, view } of simulate('fair', 3)) {
    if (state.phase === 'over') break;
    const mine = legalActions(stateFromView(view), 0);
    const real = legalActions(state, 0);
    expect(mine).toEqual(real);
    if (mine[0]) expect(applyAction(state, mine[0], { now: state.log.at(-1)!.at + 1 }).ok).toBe(true);
    void card;
  }
});
