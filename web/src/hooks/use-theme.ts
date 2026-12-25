import { useSyncExternalStore } from "react";

export function watchTheme(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** The classes that set the theme. A drawing on a canvas has to be made again when they change. */
export function useTheme(): string {
  return useSyncExternalStore(watchTheme, () => document.documentElement.className, () => "");
}

/** Reads `var(--token)` as the colour it stands for: a canvas does not know the page's variables. */
export function canvasColors(root: Element = document.documentElement): (color: string) => string {
  const style = getComputedStyle(root);
  const known = new Map<string, string>();
  return (color) => {
    if (!color.startsWith("var(")) return color;
    let value = known.get(color);
    if (value === undefined) {
      value = style.getPropertyValue(color.slice(4, -1)).trim();
      known.set(color, value);
    }
    return value;
  };
}
