import { readFileSync } from 'node:fs';
import { GameRecord } from '@sauda/contracts';
import { expect, it } from 'vitest';
import { checkInvariants, replay, stateHash } from '../src/index.js';

it('replays the fixture game to exactly the same end', () => {
  const file = new URL('../../../fixtures/games/four-players.json', import.meta.url);
  const record = GameRecord.parse(JSON.parse(readFileSync(file, 'utf8')));
  const end = replay(record);
  expect(end.phase).toBe('over');
  expect(checkInvariants(end)).toEqual([]);
  expect(stateHash(end)).toBe(record.finalHash);
});
