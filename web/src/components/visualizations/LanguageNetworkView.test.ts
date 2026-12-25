import { expect, test } from 'vitest';
import { outline } from '@/lib/visualization/family-outline';
import type { TreeNode } from '@/lib/visualization/types';
import { mainBranches } from './LanguageNetworkView';

const family = (name: string, size: number, ...children: TreeNode[]) => ({
  id: name, name, type: 'family', level: 0,
  children: [...children, ...Array.from({ length: size }, (_, i) => ({ id: `${name}${i}`, name: `${name} ${i}`, type: 'language', level: 1 }))],
}) as TreeNode;
const names = (node: TreeNode) => mainBranches(outline(node)).map(({ node }) => node.name);

test('the branches of one that holds nearly the whole family stand in for it, beside the others', () => {
  expect(names(family('Root', 0, family('Rest', 1), family('Bulk', 0, family('A', 9), family('B', 8))))).toEqual(['A', 'B', 'Rest']);
});

test('branches that share a family between them are its main ones, the largest first', () => {
  expect(names(family('Root', 0, family('Small', 4), family('Large', 6)))).toEqual(['Large', 'Small']);
});
