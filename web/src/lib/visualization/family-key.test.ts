import { expect, test } from 'vitest';
import { familyKey } from './family-key';
import type { LanguageFamilyWithChildren } from '@contracts/types';

const family = (id: string, languages: number, ...children: LanguageFamilyWithChildren[]) => ({ id, name: id, languages: Array(languages).fill({}), children }) as unknown as LanguageFamilyWithChildren;

test('a branch has the place of its family, however its id is written, and the rest have none', () => {
  const { groups, groupOf } = familyKey([family('small', 1), family('indo_european', 1, family('indo_european__germanic', 5)), family('middling', 3), family('Bookkeeping', 90)], 2);
  expect(groups.map(({ name, languages }) => [name, languages])).toEqual([['indo_european', 6], ['middling', 3]]);
  expect(['indo_european__germanic', 'indo-european', 'middling', 'small', 'Bookkeeping', null].map(groupOf)).toEqual([0, 0, 1, -1, -1, -1]);
});
