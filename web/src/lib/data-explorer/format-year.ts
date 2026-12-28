/** "3500 BCE", "70,000 BCE", "476 CE". Four-digit years take no separator.
 * There was no year 0, so a span that is written to end there ends with 1 CE. */
export function formatYear(year: number): string {
  const size = Math.abs(year) || 1;
  const digits = size >= 10_000 ? size.toLocaleString('en') : String(size);
  return `${digits} ${year < 0 ? 'BCE' : 'CE'}`;
}
