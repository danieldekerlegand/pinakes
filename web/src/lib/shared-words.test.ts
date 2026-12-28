import { describe, expect, it } from 'vitest';
import { type Shared, verdict } from './shared-words';

const found = (related: number, basic: number, leastBasic: number): Shared => ({
  languages: ['a', 'b'], compared: 1000, related: Array(related).fill({}), byChance: 10, mostByChance: 20, shuffles: 100, correspondences: [],
  basic: { related: basic, of: 100 }, leastBasic: { related: leastBasic, of: 100 },
});
const read = (...numbers: [number, number, number]) => verdict(found(...numbers), ['A', 'B']);

describe('what two languages share', () => {
  it('is nothing where chance does as well', () => {
    expect(read(20, 2, 2).beyond).toBe(false);
    expect(read(20, 2, 2).lead).toContain('no more words than chance');
  });
  it('looks inherited where the basic words lead, borrowed where they trail, and neither where they do not differ', () => {
    expect(read(87, 18, 6).reading).toContain('common ancestor');
    expect(read(180, 13, 26).reading).toContain('neighbors');
    expect(read(238, 25, 28).reading).toContain('probably borrowed');
  });
});
