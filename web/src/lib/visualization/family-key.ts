import { NOT_FAMILIES } from './family-outline';
import type { LanguageFamilyWithChildren } from '@contracts/types';

export type FamilyKey = {
  /** The largest families, largest first */
  groups: { id: string; name: string; languages: number }[];
  /** Which of them a family or a branch belongs to, or -1 */
  groupOf: (familyId: string | null | undefined) => number;
  /** The top family it lies in, or null for one that is in none */
  rootOf: (familyId: string | null | undefined) => string | null;
};

const plain = (id: string) => id.replaceAll('-', '_');

/** The few families that can each have a color of their own, and the branches that share it. */
export function familyKey(families: LanguageFamilyWithChildren[], most: number): FamilyKey {
  const count = (family: LanguageFamilyWithChildren): number => family.languages.length + family.children.reduce((sum, child) => sum + count(child), 0);
  const groups = families
    .filter(({ name }) => !NOT_FAMILIES.has(name))
    .map((family) => ({ family, id: family.id, name: family.name, languages: count(family) }))
    .sort((a, b) => b.languages - a.languages || a.name.localeCompare(b.name))
    .slice(0, most);
  const roots = new Map<string, string>();
  const under = (family: LanguageFamilyWithChildren, root: string) => {
    roots.set(plain(family.id), root);
    for (const child of family.children) under(child, root);
  };
  for (const family of families) if (!NOT_FAMILIES.has(family.name)) under(family, family.id);
  const index = new Map<string, number>();
  const visit = (family: LanguageFamilyWithChildren, i: number) => {
    index.set(plain(family.id), i);
    for (const child of family.children) visit(child, i);
  };
  groups.forEach(({ family }, i) => visit(family, i));
  return { groups: groups.map(({ id, name, languages }) => ({ id, name, languages })), groupOf: (id) => (id ? index.get(plain(id)) ?? -1 : -1), rootOf: (id) => (id ? roots.get(plain(id)) ?? null : null) };
}
