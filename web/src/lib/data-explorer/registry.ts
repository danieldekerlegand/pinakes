import { VIEWS, type ChartType } from "./views";

// ---------------------------------------------------------------------------
// Dataset & visualization type definitions
// ---------------------------------------------------------------------------

export type VisualizationType = "table" | ChartType;

export interface DatasetDefinition {
  id: string;
  name: string;
  category: string;
  endpoint: string;
  file: string;
  defaultVisualization: VisualizationType;
}

export interface VisualizationOption {
  type: VisualizationType;
  label: string;
  iconName: string;
  description: string;
}

// ---------------------------------------------------------------------------
// Visualization options registry
// ---------------------------------------------------------------------------

export const VISUALIZATION_OPTIONS: VisualizationOption[] = [
  { type: "table", label: "Table", iconName: "Table2", description: "The records themselves" },
  { type: "timeline", label: "Timeline", iconName: "Clock", description: "When each record began and ended" },
  { type: "tree", label: "Tree", iconName: "GitBranch", description: "What descends from what" },
  { type: "network", label: "Network", iconName: "Network", description: "Records joined by their links" },
  { type: "map", label: "Map", iconName: "Map", description: "Where the records are" },
  { type: "heatmap", label: "Heatmap", iconName: "Layers", description: "Two features counted against each other" },
  { type: "treemap", label: "Treemap", iconName: "LayoutGrid", description: "Groups sized by how much they hold" },
  { type: "sankey", label: "Sankey", iconName: "ArrowLeftRight", description: "How much passes from one group to another" },
  { type: "chord", label: "Chord", iconName: "Aperture", description: "How groups are matched with each other" },
];

// ---------------------------------------------------------------------------
// Dataset registry — maps every TSV dataset to its API, shapes, and viz types
// ---------------------------------------------------------------------------

export const DATASET_REGISTRY: DatasetDefinition[] = [
  // Linguistics
  { id: "language-families", name: "Language Families", category: "Linguistics", endpoint: "/api/language-families/tree", file: "families.tsv", defaultVisualization: "tree" },
  { id: "languages", name: "Languages", category: "Linguistics", endpoint: "/api/languages", file: "languages.tsv", defaultVisualization: "table" },
  { id: "etymology-relations", name: "Etymology Relations", category: "Linguistics", endpoint: "/api/etymology-relations", file: "etymology-relations.tsv", defaultVisualization: "sankey" },
  { id: "phonological-inventories", name: "Phonological Inventories", category: "Linguistics", endpoint: "/api/phonological-inventories", file: "phonological-inventories.tsv", defaultVisualization: "heatmap" },
  { id: "grammar-features", name: "Grammar Features", category: "Linguistics", endpoint: "/api/grammar-features", file: "grammar-features.tsv", defaultVisualization: "heatmap" },
  { id: "writing-systems", name: "Writing Systems", category: "Linguistics", endpoint: "/api/writing-systems", file: "writing-systems.tsv", defaultVisualization: "table" },
  { id: "verb-paradigms", name: "Verb Paradigms", category: "Linguistics", endpoint: "/api/verb-paradigms", file: "verb-paradigms.tsv", defaultVisualization: "table" },
  { id: "language-contacts", name: "Language Contacts", category: "Linguistics", endpoint: "/api/language-contacts", file: "language-contacts.tsv", defaultVisualization: "network" },
  { id: "sound-changes", name: "Sound Changes", category: "Linguistics", endpoint: "/api/sound-changes", file: "sound-changes.tsv", defaultVisualization: "table" },

  // Culture
  { id: "art-traditions", name: "Art Traditions", category: "Culture", endpoint: "/api/art-traditions", file: "art-traditions.tsv", defaultVisualization: "table" },
  { id: "literary-traditions", name: "Literary Traditions", category: "Culture", endpoint: "/api/literary-traditions", file: "literary-traditions.tsv", defaultVisualization: "table" },
  { id: "literary-works", name: "Literary Works", category: "Culture", endpoint: "/api/literary-works", file: "literary-works.tsv", defaultVisualization: "table" },
  { id: "music-traditions", name: "Music Traditions", category: "Culture", endpoint: "/api/music-traditions", file: "music-traditions.tsv", defaultVisualization: "table" },
  { id: "musical-instruments", name: "Musical Instruments", category: "Culture", endpoint: "/api/musical-instruments", file: "musical-instruments.tsv", defaultVisualization: "table" },
  { id: "dance-traditions", name: "Dance Traditions", category: "Culture", endpoint: "/api/dance-traditions", file: "dance-traditions.tsv", defaultVisualization: "table" },
  { id: "material-culture", name: "Material Culture", category: "Culture", endpoint: "/api/material-culture", file: "material-culture.tsv", defaultVisualization: "table" },
  { id: "cultural-lineages", name: "Cultural Lineages", category: "Culture", endpoint: "/api/cultural-lineages", file: "cultural-lineages.tsv", defaultVisualization: "tree" },
  { id: "kinship-systems", name: "Kinship Systems", category: "Culture", endpoint: "/api/kinship-systems", file: "kinship-systems.tsv", defaultVisualization: "table" },

  // Religion & Mythology
  { id: "religions", name: "Religions", category: "Religion", endpoint: "/api/religions", file: "religions.tsv", defaultVisualization: "table" },
  { id: "deities", name: "Deities", category: "Religion", endpoint: "/api/deities", file: "deities.tsv", defaultVisualization: "chord" },
  { id: "myth-motifs", name: "Myth Motifs", category: "Religion", endpoint: "/api/myth-motifs", file: "myth-motifs.tsv", defaultVisualization: "table" },
  { id: "narratives", name: "Narratives", category: "Religion", endpoint: "/api/narratives", file: "narratives.tsv", defaultVisualization: "table" },

  // History
  { id: "civilizations", name: "Civilizations", category: "History", endpoint: "/api/map/civilizations", file: "civilizations.tsv", defaultVisualization: "timeline" },
  { id: "empires-timeline", name: "Empires Timeline", category: "History", endpoint: "/api/empires-timeline", file: "empires-timeline.tsv", defaultVisualization: "timeline" },
  { id: "empire-phases", name: "Empire Phases", category: "History", endpoint: "/api/map/empires-timeline", file: "empire-phases.tsv", defaultVisualization: "map" },
  { id: "archaeological-cultures", name: "Archaeological Cultures", category: "History", endpoint: "/api/archaeological-cultures", file: "archaeological-cultures.tsv", defaultVisualization: "table" },
  { id: "battles", name: "Battles", category: "History", endpoint: "/api/battles", file: "battles.tsv", defaultVisualization: "map" },
  { id: "migration-routes", name: "Migration Routes", category: "History", endpoint: "/api/migration-routes", file: "migration-routes.tsv", defaultVisualization: "map" },
  { id: "urheimat-hypotheses", name: "Urheimat Hypotheses", category: "History", endpoint: "/api/urheimat-hypotheses", file: "urheimat-hypotheses.tsv", defaultVisualization: "table" },
  { id: "settlements", name: "Settlements", category: "History", endpoint: "/api/settlements", file: "settlements.tsv", defaultVisualization: "map" },

  // Trade & Economics
  { id: "trade-goods", name: "Trade Goods", category: "Trade", endpoint: "/api/trade-goods", file: "trade-goods.tsv", defaultVisualization: "sankey" },
  { id: "trade-routes", name: "Trade Routes", category: "Trade", endpoint: "/api/trade-routes", file: "trade-routes.tsv", defaultVisualization: "map" },

  // Food
  { id: "cuisines", name: "Cuisines", category: "Food", endpoint: "/api/cuisines", file: "cuisines.tsv", defaultVisualization: "table" },
  { id: "cuisine-items", name: "Cuisine Items", category: "Food", endpoint: "/api/cuisine-items", file: "cuisine-items.tsv", defaultVisualization: "treemap" },
  { id: "ingredient-origins", name: "Ingredient Origins", category: "Food", endpoint: "/api/ingredient-origins", file: "ingredient-origins.tsv", defaultVisualization: "table" },
  { id: "cooking-techniques", name: "Cooking Techniques", category: "Food", endpoint: "/api/cooking-techniques", file: "cooking-techniques.tsv", defaultVisualization: "table" },

  // Genetics
  { id: "haplogroups", name: "Haplogroups", category: "Genetics", endpoint: "/api/haplogroups", file: "haplogroups.tsv", defaultVisualization: "tree" },

  // Architecture
  { id: "architectural-styles", name: "Architectural Styles", category: "Architecture", endpoint: "/api/architectural-styles", file: "architectural-styles.tsv", defaultVisualization: "table" },
  { id: "building-types", name: "Building Types", category: "Architecture", endpoint: "/api/building-types", file: "building-types.tsv", defaultVisualization: "table" },
];

// ---------------------------------------------------------------------------
// Pure helper functions
// ---------------------------------------------------------------------------

export function getDatasetCategories(datasets: DatasetDefinition[]): string[] {
  const cats = new Set(datasets.map((d) => d.category));
  return Array.from(cats).sort();
}

/** The table, plus every chart this dataset has a view for. */
export function getCompatibleVisualizations(dataset: DatasetDefinition): VisualizationOption[] {
  const views = VIEWS[dataset.id] ?? {};
  return VISUALIZATION_OPTIONS.filter((v) => v.type === "table" || v.type in views);
}

export function getSuggestedVisualization(dataset: DatasetDefinition): VisualizationOption {
  return VISUALIZATION_OPTIONS.find((v) => v.type === dataset.defaultVisualization)!;
}

export function filterDatasets(
  datasets: DatasetDefinition[],
  query: string,
  category: string | null
): DatasetDefinition[] {
  let filtered = datasets;
  if (category) {
    filtered = filtered.filter((d) => d.category === category);
  }
  if (query.trim()) {
    const q = query.toLowerCase();
    filtered = filtered.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    );
  }
  return filtered;
}
