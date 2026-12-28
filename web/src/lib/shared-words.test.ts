import { describe, expect, it } from 'vitest';
import { type Shared, verdict } from './shared-words';

const read = (related: number, kin: boolean | null, basic = 10, leastBasic = 10, families: Shared['kinship']['families'] = ['Uralic', kin ? 'Uralic' : 'Turkic']) => verdict({
  languages: ['a', 'b'], kinship: { related: kin, families }, compared: 1000, beyondChance: related > 40, related: Array(related).fill({}), byChance: 10.4, correspondences: [],
  basic: { related: basic, of: 100 }, leastBasic: { related: leastBasic, of: 100 },
}, ['A', 'B']);

describe('what two languages share', () => {
  it('is hardly anything near what chance gives, for kin too', () => {
    expect(read(35, null).lead).toContain('hardly more words than chance');
    expect(read(35, null, 6, 1).reading).not.toMatch(/ancestor|borrowed/);
    expect(read(20, true).reading).toContain('parted too long ago');
  });
  it('never makes kin of two languages, however many basic words they share', () => {
    expect(read(100, false, 30, 5).reading).toContain('No common ancestor of the two is established: one is Uralic, the other Turkic');
    expect(read(100, null, 30, 5).reading).toContain('no sure record');
    expect(read(100, false, 9, 25, [null, null]).reading).toContain('is established. Words shared like this are mostly borrowed');
  });
  it('says how the basic words lean only where they do', () => {
    expect(read(100, true, 22, 6).reading).toContain('share most in the basic words');
    expect(read(158, false, 9, 25).reading).toContain('share least in the basic words');
    expect(read(200, true, 25, 28).reading).not.toContain('basic words');
  });

  it('never names a family it was not given', () => {
    for (const related of [0, 100]) for (const kin of [true, false]) {
      const { reading } = read(related, kin, 10, 10, [null, null]);
      expect(reading).not.toMatch(/null|undefined/);
    }
    expect(read(100, true, 10, 10, [null, null]).reading).toContain('Both are of one family');
  });
});
