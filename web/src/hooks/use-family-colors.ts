import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { canvasColors, useTheme } from '@/hooks/use-theme';
import { familyKey, type FamilyKey } from '@/lib/visualization/family-key';
import type { LanguageFamilyWithChildren } from '@contracts/types';

const COLORS = Array.from({ length: 7 }, (_, i) => `var(--viz-${i + 1})`);

/** The color of each language's family on the map, with the key that says which is which. Undefined until the families have loaded. */
export function useFamilyColors(): { colorOf: (familyId: string | null | undefined) => string; key: (FamilyKey['groups'][number] & { color: string })[]; other: string } {
  const { data } = useQuery<LanguageFamilyWithChildren[]>({ queryKey: ['/api/language-families/tree'] });
  const theme = useTheme();
  const { groups, groupOf } = useMemo(() => familyKey(data ?? [], COLORS.length), [data]);
  return useMemo(() => {
    const resolve = canvasColors();
    const colors = COLORS.map((color) => resolve(color));
    const other = resolve('var(--viz-neutral)');
    return { other, key: groups.map((group, i) => ({ ...group, color: colors[i] })), colorOf: (id) => colors[groupOf(id)] ?? other };
    // The colors of a theme are read from the page, so they are read again when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, groupOf, theme]);
}
