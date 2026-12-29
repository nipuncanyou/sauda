import { describe, expect, it } from 'vitest';
import { ACTION_NAMES, CARDS, Card, DECK, DEFAULT_RULES, GROUPS, GROUP_INFO, RulesConfig } from '../src/index.js';

const of = (kind: Card['kind']) => DECK.filter((c) => c.kind === kind);

describe('deck, brief 3.1 to 3.9', () => {
  it('has 106 unique, valid cards in the stated proportions', () => {
    expect(DECK).toHaveLength(106);
    expect(Object.keys(CARDS).filter((id) => !/-d[23]$/.test(id))).toHaveLength(106);
    for (const c of DECK) Card.parse(c);
    expect([of('money'), of('property'), of('wild'), of('rent'), of('action')].map((x) => x.length)).toEqual([20, 28, 11, 13, 34]);
  });
  it('holds 57 crore of money', () => expect(of('money').reduce((n, c) => n + c.value, 0)).toBe(57));
  it('gives every card except the two any-group wilds a value', () => {
    expect(DECK.filter((c) => c.value === 0).map((c) => c.id)).toEqual(['wild-any-01', 'wild-any-02']);
  });
  it('has one city per slot in each set', () => {
    for (const g of GROUPS) expect(GROUP_INFO[g].cities).toHaveLength(GROUP_INFO[g].size);
  });
  it('covers every action', () => {
    expect(new Set(of('action').map((c) => (c.kind === 'action' ? c.action : '')))).toEqual(new Set(ACTION_NAMES));
  });
  it('uses the owner ruling for the rail and aasman wild', () => expect(CARDS['wild-aasman-rail-01']?.value).toBe(4));
  it('ships a valid default config', () => expect(RulesConfig.parse(DEFAULT_RULES)).toEqual(DEFAULT_RULES));
});
