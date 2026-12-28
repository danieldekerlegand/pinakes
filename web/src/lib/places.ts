/** The address of the place a reader is at, without what they chose there. The atlas holds many places at one path, told apart by what is asked of it. */
export function placeAt(path: string, search: string): string {
  if (path !== "/") return path;
  const asked = new URLSearchParams(search);
  return asked.get("panel") ? `/?panel=${asked.get("panel")}` : `/?view=${asked.get("view") ?? "map"}`;
}
