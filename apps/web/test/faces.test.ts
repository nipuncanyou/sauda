import { expect, it } from 'vitest';
import { draw } from '../src/render/faces/plate.js';

it('writes the count on the top card of a set and nothing on the cards under it', () => {
  const words = (held?: number) => [...draw({ card: 'prop-mum-01' as never, size: 'tiny', held }).matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1]);
  expect(words()).toEqual(['Set of 2']);
  expect(words(2)).toEqual(['2 of 2']);
  expect(words(0)).toEqual([]);
});
