import { expect, it } from 'vitest';
import { firstYear, recordsOver } from './TimeSlider';
import { broadStatus } from '@/lib/visualization/data-transformers';

it('counts a record in every stretch it lasted through', () => {
  const periods = [{ start: 0, end: 49 }, { start: 50, end: null }, { start: null, end: 20 }, { start: -90, end: -10 }, { start: null, end: null }];
  expect(recordsOver(periods, 0, 100, 4)).toEqual([2, 1, 1, 1]);
});

it('starts at the first record, to the thousand below', () => {
  expect(firstYear([{ start: -3100, end: null }, { start: 40, end: 50 }], 2000, -10000)).toBe(-4000);
  expect(firstYear([], 2000, -10000)).toBe(-3000);
  expect(firstYear([{ start: -300000, end: null }], 2000, -10000)).toBe(-10000);
});

it('reads the published wordings of a status', () => {
  expect(['Living', 'Severely endangered', 'Definiteley endangered', 'Moribund', 'Dormant', '', null].map(broadStatus))
    .toEqual(['living', 'endangered', 'endangered', 'endangered', 'extinct', '', '']);
});
