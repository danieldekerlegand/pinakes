import { useLayoutEffect } from "react";
import { useLocation, useSearch } from "wouter";

const PAGES: Record<string, string> = {
  "/explore": "Data tables", "/embed": "Languages", "/text-analyzer": "Origins of a text", "/word-etymology": "Word origins", "/stories": "Stories", "/quiz": "Quiz",
  "/shared/quiz": "A quiz result", "/contribute": "Contribute", "/scraper": "Scraper", "/civilization-timeline": "Civilizations through time", "/mesopotamia": "Mesopotamia",
  "/culture-profile": "Culture", "/entity": "Record", "/advanced-tools": "Query the graph", "/collections": "Collections", "/shared/collection": "A shared collection",
  "/ai-review": "AI drafts", "/ancestry": "Your ancestry", "/hypotheses": "Open questions", "/around": "Around you", "/immersive": "World in the round",
  "/endangered-languages": "Languages at risk", "/living-dataset": "The data behind the atlas",
};
const PANELS: Record<string, string> = {
  phonology: "The sounds of two languages", grammar: "How languages work", writing: "Writing systems", verbs: "One verb, two languages", "word-etymology": "Word origins",
  comparison: "The same words, side by side", distance: "Which languages are nearest?", "text-analyzer": "Origins of a text", correlation: "What goes together", explore: "Datasets",
  "data-overview": "What the atlas holds", discover: "Cultures", mesopotamia: "Mesopotamia",
};
const VIEWS: Record<string, string> = {
  map: "Map of languages", "map-3d": "3D map", tree: "Language families", network: "The network of language families", timeline: "Languages through time",
  lineage: "Lineages", explorer: "Connections",
};

/** What the page at an address is called, before its own data has said more. */
export function titleOf(path: string, search: string): string | undefined {
  const asked = new URLSearchParams(search);
  if (path === "/") return PANELS[asked.get("panel") ?? ""] ?? VIEWS[asked.get("view") ?? ""];
  if (path === "/embed") return PANELS[asked.get("panel") ?? ""] ?? VIEWS[asked.get("view") ?? ""] ?? PAGES[path];
  return Object.entries(PAGES).find(([page]) => path === page || path.startsWith(`${page}/`))?.[1] ?? "Page not found";
}

export const usePageTitle = () => titleOf(useLocation()[0], useSearch());

/** Names the browser's tab after the page. A record puts its own name there once it has come. */
export function useTabTitle() {
  const title = usePageTitle();
  // Ahead of the effects of the page itself, which knows better
  useLayoutEffect(() => {
    document.title = title ? `${title} | Pinakes` : "Pinakes: an atlas of languages and cultures";
  }, [title, useLocation()[0]]);
}
