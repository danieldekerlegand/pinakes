import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { canvasColors, useTheme } from '@/hooks/use-theme';
import { familyKey, type FamilyKey } from '@/lib/visualization/family-key';
import type { LanguageFamilyWithChildren } from '@contracts/types';

const COLORS = Array.from({ length: 7 }, (_, i) => `var(--viz-${i + 1})`);

/** A muted color for a family with none in the key, the same every time: neighbors differ, and none shouts. */
function quiet(root: string | null, theme: string): string | null {
  if (root === null) return null;
  let hash = 0;
  for (const letter of root) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return `hsl(${(hash * 137) % 360}, 24%, ${theme === 'dark' ? 52 : 56}%)`;
}
/** How the key shows them: a few of those colors together. */
export const QUIET = `linear-gradient(to right, ${[20, 110, 200, 290].map((hue, i) => `hsl(${hue}, 45%, 54%) ${i * 25}% ${(i + 1) * 25}%`).join(', ')})`;

/** The color of each language's family on the map, with the key that says which is which. Undefined until the families have loaded, which they are only where languages are `shown`. */
export function useFamilyColors(shown = true): { colorOf: (familyId: string | null | undefined) => string; key: (FamilyKey['groups'][number] & { color: string })[]; other: string; failed: boolean; retry: () => unknown } {
  const { data, isError, refetch: retry } = useQuery<LanguageFamilyWithChildren[]>({ queryKey: ['/api/language-families/tree'], enabled: shown, retryOnMount: false });
  const failed = shown && isError;
  const theme = useTheme();
  const { groups, groupOf, rootOf } = useMemo(() => familyKey(data ?? [], COLORS.length), [data]);
  return useMemo(() => {
    const resolve = canvasColors();
    const colors = COLORS.map((color) => resolve(color));
    const other = resolve('var(--viz-neutral)');
    return { failed, retry, other, key: groups.map((group, i) => ({ ...group, color: colors[i] })), colorOf: (id) => colors[groupOf(id)] ?? quiet(rootOf(id), theme) ?? other };
    // The colors of a theme are read from the page, so they are read again when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, groupOf, rootOf, theme, failed, retry]);
}
