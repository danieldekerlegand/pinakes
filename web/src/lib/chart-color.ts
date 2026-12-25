/** The first seven entries of a chart, in fixed order; anything after them is neutral. */
export function entityColor(rank: number): string {
  return rank >= 0 && rank < 7 ? `var(--viz-${rank + 1})` : 'var(--viz-neutral)';
}
