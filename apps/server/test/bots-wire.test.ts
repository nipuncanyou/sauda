import { afterEach, expect, test } from 'vitest';
import { RecordResponse } from '@sauda/contracts';
import { autoplay, Client, dice, serve, sleep, stopAll, table, until } from './helper.js';
import { checkSecrets, truth } from './whole.js';

afterEach(stopAll);

test('two people and three bots over real sockets, one person dropping and coming back', async () => {
  const seed = 'bots-on-the-wire';
  const { url } = await serve({
    reactionHoldMs: 20, intentsPerSecond: 1000, newSeed: () => seed, newBotSeed: () => 3, botPace: { move: [5, 15], answer: [5, 15] },
  });
  const people = await table(url, ['Asha', 'Bilal']);
  const [asha, bilal] = people as [Client, Client];
  for (let i = 0; i < 3; i++) asha.lobby({ type: 'addBot' });
  await until('three bots', () => bilal.room!.members.length === 5);
  // A changed setting clears Bilal's ready only.
  asha.lobby({ type: 'settings', settings: { setsToWin: 2 } });
  await until('the settings', () => bilal.room!.settings.setsToWin === 2);
  bilal.lobby({ type: 'ready', ready: true });
  await until('ready', () => asha.room!.members.filter((m) => m.ready).length === 4);
  asha.lobby({ type: 'start' });
  await until('the deal', () => people.every((c) => c.view !== null));

  autoplay(asha, dice(1));
  const stop = autoplay(bilal, dice(2));
  await until('some play', () => bilal.view!.version > 15);
  stop();
  const seq = bilal.lastSeq;
  bilal.socket.disconnect();
  await sleep(100);
  await bilal.connect(seq);
  autoplay(bilal, dice(3));
  await until('a win', () => people.every((c) => c.room!.status === 'finished'), 100_000);

  const answer = RecordResponse.parse(await asha.fetchRecord());
  const bots = asha.room!.members.filter((m) => m.bot);
  expect(answer.pairs).toHaveLength(4);
  for (const { seat, name, key } of answer.pairs) {
    const bot = bots.find((m) => m.seat === seat);
    expect(key).toBe(bot ? `bot:${name.toLowerCase()}` : (await bilal.fetchRecord()).pairs.find((p) => p.seat === answer.seat)!.key);
  }
  people.forEach((c) => c.socket.disconnect());
  const states = truth(answer);
  for (const c of people) {
    expect(checkSecrets(c, people, states, seed)).toBeGreaterThan(1000);
    expect(c.heard.some(({ text }) => /"bot-/.test(text))).toBe(false);
    expect(c.updates.flatMap((u) => u.events.map((e) => e.seq))).toEqual(states.at(-1)!.log.map((e) => e.seq));
  }
}, 150_000);
