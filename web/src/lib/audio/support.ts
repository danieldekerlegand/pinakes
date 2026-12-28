/** Detect audio support from a real (or fake) `document`. */
export function detectAudioSupport(
  doc?: { createElement?: (tag: string) => unknown } | null,
): boolean {
  try {
    if (!doc?.createElement) return false;
    const el = doc.createElement("audio") as { canPlayType?: unknown } | null;
    return !!el && typeof el.canPlayType === "function";
  } catch {
    return false;
  }
}
