import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders above the whole page, or above whatever is in full screen. A map stacks its
 * controls inside itself, so a drawer drawn there would be trapped under the page header.
 */
export function PageLayer({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return <>{children}</>;
  return createPortal(children, document.fullscreenElement ?? document.body);
}
