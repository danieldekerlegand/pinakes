import { expect, test } from 'vitest';
import { find, outline } from './family-outline';
import type { TreeNode } from './types';

const language = (name: string) => ({ id: name, name, type: 'language', level: 1 }) as TreeNode;
const family = (name: string, children: TreeNode[]) => ({ id: name, name, type: 'family', level: 0, children }) as TreeNode;
const tree = family('Root', [language('Zed'), language('Ay'), family('Small', [language('Ayo')]), family('Large', [language('B'), language('C')])]);

test('branches come largest first, and count every language below them', () => {
  const { languages, branches, leaves } = outline(tree);
  expect(languages).toBe(5);
  expect(branches.map(({ node, languages }) => [node.name, languages])).toEqual([['Large', 2], ['Small', 1]]);
  expect(leaves.map(({ name }) => name)).toEqual(['Ay', 'Zed']);
});

test('a name is found wherever it lies, with the way to it, the exact one first', () => {
  const found = find([outline(tree)], 'ay');
  expect(found.map(({ node }) => node.name)).toEqual(['Ay', 'Ayo']);
  expect(found[1].path.map(({ name }) => name)).toEqual(['Root', 'Small']);
});
