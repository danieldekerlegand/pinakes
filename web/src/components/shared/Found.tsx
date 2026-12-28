/** Tells those who cannot see a list how much of it is left by what they typed or chose. */
export function Found({ sought, count, one, many }: { sought: unknown; count: number; one: string; many: string }) {
  return <p role="status" className="sr-only">{sought ? (count === 0 ? "Nothing found" : `${count.toLocaleString("en")} ${count === 1 ? one : many} found`) : ""}</p>;
}
