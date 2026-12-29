import { afterEach, test } from 'vitest';
import { MODES, type RoomSettings } from '@sauda/contracts';
import { stopAll } from './helper.js';
import { wholeGame } from './whole.js';

afterEach(stopAll);

test.each(['bada', 'toofan', 'shanti'])('five clients play a %s game to a win, one dropping mid-payment', async (id) => {
  const n = MODES.findIndex((m) => m.id === id);
  await wholeGame(n + 1, structuredClone(MODES[n]!.rules) as Partial<RoomSettings>);
}, 150_000);

test('five clients play three decks to a win, one dropping mid-payment', () => wholeGame(8, { decks: 3, setsToWin: 4 }), 150_000);
