import { useRef } from "react";

/** Moves each id into the first free slot, and leaves those already seated where they are. */
export function seat(seats: ReadonlyMap<string, number>, ids: string[]): Map<string, number> {
  const kept = new Map([...seats].filter(([id]) => ids.includes(id)));
  for (const id of ids) {
    if (kept.has(id)) continue;
    const taken = new Set(kept.values());
    let slot = 0;
    while (taken.has(slot)) slot += 1;
    kept.set(id, slot);
  }
  return kept;
}

/** A slot for each chosen id that stays its own while it is chosen, so that its colour does too. */
export function useSlots(ids: string[]): (id: string) => number {
  const seats = useRef<Map<string, number>>(new Map());
  seats.current = seat(seats.current, ids);
  return (id) => seats.current.get(id) ?? 0;
}
