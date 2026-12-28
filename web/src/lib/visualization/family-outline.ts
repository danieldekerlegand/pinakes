import type { TreeNode } from './types';

/** Glottolog's headings for languages that are kept together for some other reason than descent. */
export const NOT_FAMILIES = new Set(['Artificial Language', 'Bookkeeping', 'Mixed Language', 'No family recorded', 'Pidgin', 'Sign Language', 'Speech Register', 'Unattested', 'Unclassifiable']);
/** What a reader would call them, where their own name says little. */
export const CLEARER: Record<string, string> = {
  'Artificial Language': 'Invented languages',
  Bookkeeping: 'Entries since withdrawn from the catalog',
  Pidgin: 'Pidgins',
  'Sign Language': 'Sign languages',
  'Mixed Language': 'Mixed languages',
  'Speech Register': 'Registers of speech',
  Unattested: 'Known to have been spoken, but never written down',
  Unclassifiable: 'Too little known to be placed',
};

/** A family's name, or what a reader would call one that is only a heading. */
export const familyLabel = (name: string) => CLEARER[name] ?? name;

export type Branch = { node: TreeNode; languages: number; branches: Branch[]; leaves: TreeNode[] };

/** A family with its branches, largest first, then its own languages by name. */
export function outline(node: TreeNode): Branch {
  const branches = (node.children ?? []).filter(({ type }) => type === 'family').map(outline).sort((a, b) => b.languages - a.languages || a.node.name.localeCompare(b.node.name));
  const leaves = (node.children ?? []).filter(({ type }) => type === 'language').sort((a, b) => a.name.localeCompare(b.name));
  return { node, branches, leaves, languages: leaves.length + branches.reduce((sum, { languages }) => sum + languages, 0) };
}

export type Found = { node: TreeNode; path: TreeNode[] };

/** Every family and language with the text in its name, those that begin with it first, each with the families it lies in. */
export function find(branches: Branch[], text: string): Found[] {
  const wanted = text.toLowerCase();
  const found: Found[] = [];
  const visit = (branch: Branch, path: TreeNode[]) => {
    const here = [...path, branch.node];
    if (branch.node.name.toLowerCase().includes(wanted)) found.push({ node: branch.node, path });
    for (const leaf of branch.leaves) if (leaf.name.toLowerCase().includes(wanted)) found.push({ node: leaf, path: here });
    for (const child of branch.branches) visit(child, here);
  };
  for (const branch of branches) visit(branch, []);
  const rank = ({ node: { name } }: Found) => (name.toLowerCase() === wanted ? 0 : name.toLowerCase().startsWith(wanted) ? 1 : 2);
  return found.sort((a, b) => rank(a) - rank(b));
}
