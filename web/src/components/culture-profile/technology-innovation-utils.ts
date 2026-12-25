export interface Innovation {
  id: string;
  name: string;
  category: string;
  cultureProfileIds: string[];
  yearInvented: number | null;
  regionOfOrigin: string;
  description: string;
  diffusionPath: string[];
  relatedInnovations: string[];
  associatedLanguages: string[];
  sources: string[];
}

export const INNOVATION_CATEGORY_COLORS: Record<string, string> = {
  writing: "bg-indigo-100 text-indigo-800",
  metallurgy: "bg-muted text-foreground",
  agriculture: "bg-green-100 text-green-800",
  water_management: "bg-cyan-100 text-cyan-800",
  transportation: "bg-amber-100 text-amber-800",
  astronomy: "bg-violet-100 text-violet-800",
  mathematics: "bg-blue-100 text-blue-800",
  medicine: "bg-teal-100 text-teal-800",
  military: "bg-red-100 text-red-800",
  construction: "bg-muted text-foreground",
};

export function formatInnovationYear(year: number | null): string {
  if (year === null) return "Unknown";
  if (year < 0) return `${Math.abs(year)} BCE`;
  return `${year} CE`;
}

export function filterInnovationsByCulture(
  innovations: Innovation[],
  cultureProfileId: string | undefined,
): Innovation[] {
  if (!cultureProfileId) return innovations;
  return innovations.filter((i) => i.cultureProfileIds.includes(cultureProfileId));
}

export function getUniqueInnovationCategories(innovations: Innovation[]): string[] {
  return Array.from(new Set(innovations.map((i) => i.category))).sort();
}

export function sortInnovationsByYear(innovations: Innovation[]): Innovation[] {
  return [...innovations].sort((a, b) => {
    if (a.yearInvented === null && b.yearInvented === null) return 0;
    if (a.yearInvented === null) return 1;
    if (b.yearInvented === null) return -1;
    return a.yearInvented - b.yearInvented;
  });
}

export function formatCategoryLabel(category: string): string {
  return category
    .split("_")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}
