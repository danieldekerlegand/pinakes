/** "3500 BCE", "70,000 BCE", "476 CE". Four-digit years take no separator. */
export function formatYear(year: number): string {
  const size = Math.abs(year);
  const digits = size >= 10_000 ? size.toLocaleString('en') : String(size);
  return `${digits} ${year < 0 ? 'BCE' : 'CE'}`;
}
