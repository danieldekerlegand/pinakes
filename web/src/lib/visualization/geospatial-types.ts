import type { Feature, Polygon, MultiPolygon, Point, LineString, GeoJsonProperties } from 'geojson';

// ============================================================================
// Time Period Types
// ============================================================================

export interface TimePeriod {
  start: number; // Year (negative for BCE)
  end: number | null; // null means "to present"
  label: string; // Human-readable label (e.g., "Classical Period", "500-200 BCE")
}

// ============================================================================
// Language Range Types
// ============================================================================

export type RangeType = 'current' | 'historical' | 'reconstructed' | 'place';

export interface LanguageRangeProperties extends NonNullable<GeoJsonProperties> {
  languageId: string;
  languageName: string;
  nativeName?: string;
  familyId: string;
  familyName: string;
  rangeType: RangeType;
  timePeriod: TimePeriod;
  confidence?: number; // 1-100, for reconstructed ranges
  sources: string[]; // Array of source citations
  license?: string;
  /** Where the published outline comes from; a hand-drawn one has none. */
  sourceUrl?: string;
  totalSpeakers?: number;
  region?: string;
  status?: string;
  iso639_1?: string;
  iso639_2?: string;
}

/** A language with a place but no recorded area is a point. */
export type LanguageRangeFeature = Feature<Polygon | MultiPolygon | Point, LanguageRangeProperties>;

// ============================================================================
// Archaeological Site Types
// ============================================================================

export type SiteType =
  | 'settlement'
  | 'burial'
  | 'temple'
  | 'fortification'
  | 'workshop'
  | 'ceremonial'
  | 'unknown';

/** A period whose start may not be recorded. */
export type MaybeDated = Omit<TimePeriod, 'start'> & { start: number | null };

export interface ArchaeologicalSiteProperties extends NonNullable<GeoJsonProperties> {
  siteId: string;
  name: string;
  siteType: SiteType;
  timePeriod: MaybeDated;
  associatedLanguageIds: string[]; // Languages spoken at this site
  associatedCultureIds: string[]; // Material cultures found
  excavationStatus: 'unexcavated' | 'partial' | 'extensive' | 'complete';
  findings: string[]; // Brief descriptions of major findings
  importance: number | null; // 1-100, for marker sizing
  confidence: number; // 1-100, for attribution confidence
  sources: string[];
}

export type ArchaeologicalSiteFeature = Feature<Point, ArchaeologicalSiteProperties>;

// ============================================================================
// Civilization Types
// ============================================================================

export interface CivilizationProperties extends NonNullable<GeoJsonProperties> {
  civilizationId: string;
  name: string;
  nativeName?: string;
  timePeriod: TimePeriod;
  associatedLanguageIds: string[]; // Languages spoken in this civilization
  writingSystems: string[]; // Writing systems used
  politicalStructure?: string; // Empire, city-state, etc.
  capital?: string;
  population?: number; // Estimated population at peak
  sources: string[];
  description?: string; // Short prose description, when curated
  // Provenance columns (US-003 write-back): where an acquired civilization came
  // from. Present on Wikidata-acquired rows, blank on hand-curated ones.
  wikidataQid?: string; // e.g. "Q4752820"
  sourceUrl?: string; // canonical Wikidata entity URL
  retrievedAt?: string; // ISO acquisition timestamp
  confidence?: number; // 0–1 acquisition confidence
}

export type CivilizationFeature = Feature<Polygon | MultiPolygon, CivilizationProperties>;

// ============================================================================
// Empire Timeline Types
// ============================================================================

export type EmpirePhase = 'founding' | 'rise' | 'expansion' | 'peak' | 'decline' | 'collapse';

export interface EmpireTimelineProperties extends NonNullable<GeoJsonProperties> {
  empireId: string;
  name: string;
  phase: EmpirePhase;
  timePeriod: TimePeriod;
  capital?: string;
  territoryKm2?: number;
  population?: number;
  keyEvent: string;
  successorId?: string;
  predecessorId?: string;
  associatedLanguageIds: string[];
  sources: string[];
  notes?: string;
}

export type EmpireTimelineFeature = Feature<Polygon | MultiPolygon, EmpireTimelineProperties>;

// ============================================================================
// Historical Route Types
// ============================================================================

export type RouteType =
  | 'trade'
  | 'migration'
  | 'conquest'
  | 'colonization'
  | 'diaspora'
  | 'pilgrimage'
  | 'communication'
  | 'unknown';

export interface HistoricalRouteProperties extends NonNullable<GeoJsonProperties> {
  routeId: string;
  name: string;
  routeType: RouteType;
  timePeriod: TimePeriod;
  associatedLanguageIds: string[]; // Languages spread along this route
  linguisticImpact?: string; // Description of linguistic influence
  tradedGoods?: string[]; // For trade routes
  direction?: 'bidirectional' | 'unidirectional'; // Direction of primary flow
  sources: string[];
}

export type HistoricalRouteFeature = Feature<LineString, HistoricalRouteProperties>;

// ============================================================================
// Archaeological Culture Types
// ============================================================================

export type SubsistencePattern =
  | 'hunting-gathering'
  | 'hunting-gathering with early cultivation'
  | 'early agriculture'
  | 'agriculture'
  | 'agriculture and herding'
  | 'agriculture and fishing'
  | 'agriculture, trade'
  | 'pastoral nomadism'
  | 'mixed farming'
  | 'mixed farming and herding'
  | 'intensive agriculture'
  | 'irrigation agriculture'
  | 'intensive irrigation agriculture'
  | 'millet agriculture'
  | 'rice agriculture'
  | 'horticulture and fishing'
  | 'big-game hunting'
  | 'bison hunting'
  | 'hunting, fishing, gathering'
  | 'unknown';

export interface ArchaeologicalCultureProperties extends NonNullable<GeoJsonProperties> {
  cultureId: string;
  name: string;
  region: string;
  timePeriod: MaybeDated;
  subsistencePattern: SubsistencePattern;
  potteryStyle: string;
  burialPractices: string;
  materialCultureTraits: string;
  probableLanguageFamily: string;
  probableHaplogroups: string[];
  predecessorCultureIds: string[];
  successorCultureIds: string[];
  confidence: number; // 1-100
  sources: string[];
  description: string;
}

/** A culture with no recorded outline is a point. */
export type ArchaeologicalCultureFeature = Feature<Polygon | MultiPolygon | Point, ArchaeologicalCultureProperties>;

// ============================================================================
// Material Culture Types
// ============================================================================

export type CultureType =
  | 'pottery'
  | 'burial'
  | 'architecture'
  | 'tools'
  | 'art'
  | 'clothing'
  | 'weapons'
  | 'unknown';

export interface MaterialCultureProperties extends NonNullable<GeoJsonProperties> {
  cultureId: string;
  name: string;
  cultureType: CultureType;
  timePeriod: TimePeriod;
  associatedLanguageIds: string[]; // Languages associated with this culture
  description?: string;
  sources: string[];
}

export type MaterialCultureFeature = Feature<Point | Polygon | MultiPolygon, MaterialCultureProperties>;

// ============================================================================
// Distribution Point for Heatmap
// ============================================================================

export interface MaterialCultureDistribution {
  lat: number;
  lng: number;
  intensity: number; // 0-1, for heatmap
  cultureId: string;
  timePeriod: TimePeriod;
}

// ============================================================================
// River & Water Feature Types
// ============================================================================

export type WaterType = 'river' | 'lake' | 'sea' | 'strait' | 'canal';
export type WaterHistoricalImportance = 'trade-route' | 'boundary' | 'settlement-hub';

export interface RiverWaterFeature {
  id: string;
  name: string;
  alternateNames: string[];
  waterType: WaterType;
  coordinates: [number, number][]; // [lng, lat] pairs
  lengthKm: number | null;
  region: string;
  timeStart: number | null;
  timeEnd: number | null;
  historicalImportance: WaterHistoricalImportance | '';
  associatedCivilizations: string[];
  associatedLanguages: string[];
  modernName: string;
  description: string;
}

// ============================================================================
// Layer Configuration Types
// ============================================================================

export type LayerType =
  | 'language-ranges'
  | 'language-range-polygons'
  | 'language-points'
  | 'archaeological-sites'
  | 'archaeological-cultures'
  | 'civilizations'
  | 'routes'
  | 'battles'
  | 'material-culture'
  | 'material-culture-heatmap'
  | 'cuisines'
  | 'music'
  | 'religions'
  | 'haplogroups'
  | 'language-contacts'
  | 'genetic-linguistic-correlation'
  | 'foodway-events'
  | 'kinship-systems'
  | 'dance'
  | 'architectural-styles'
  | 'ingredient-origins'
  | 'cooking-techniques'
  | 'mythology'
  | 'urheimat-hypotheses'
  | 'empires-timeline'
  | 'settlements'
  | 'density-heatmap'
  | 'rivers-and-waters';

export type LayerCategory =
  | 'languages'
  | 'archaeology'
  | 'civilizations'
  | 'routes'
  | 'culture'
  | 'cuisines'
  | 'music'
  | 'dance'
  | 'religions'
  | 'genetics'
  | 'geography';

// ============================================================================
// Blend Mode Types (for territory overlap visualization)
// ============================================================================

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface PolygonStyle {
  fillColor?: string;
  fillOpacity: number;
  strokeColor?: string;
  strokeWeight: number;
  strokeOpacity?: number;
}

export interface MarkerStyle {
  color?: string;
  size: number;
  opacity: number;
  strokeColor?: string;
  strokeWeight?: number;
}

export interface LineStyle {
  color?: string;
  weight: number;
  opacity: number;
  dashArray?: string;
}

export interface HeatmapStyle {
  radius: number;
  blur: number;
  maxZoom: number;
  gradient?: Record<number, string>;
}

export interface RenderStyle {
  polygon?: PolygonStyle;
  marker?: MarkerStyle;
  line?: LineStyle;
  heatmap?: HeatmapStyle;
}

export interface LayerConfig {
  id: string;
  type: LayerType;
  category: LayerCategory;
  name: string;
  visible: boolean;
  opacity: number; // 0-1
  zIndex: number;
  renderStyle: RenderStyle;
  blendMode?: BlendMode; // CSS blend mode for territory overlap visualization
}

// ============================================================================
// Narration Point Types
// ============================================================================

export interface NarrationPoint {
  id: string;
  year: number;
  title: string;
  description: string;
  category?: 'political' | 'cultural' | 'linguistic' | 'scientific' | 'military';
}

// ============================================================================
// Time Slider State
// ============================================================================

export interface TimeSliderState {
  currentYear: number; // Integer year (negative for BCE)
  minYear: number;
  maxYear: number;
  isPlaying: boolean;
  playbackSpeed: number; // Years per second (10, 50, 100, 200)
  stepSize: number; // Years per step for manual stepping (10, 50, 100)
}

// ============================================================================
// Overall Layer State
// ============================================================================

export interface LayerState {
  activeLayers: Set<string>; // Set of layer IDs that are visible
  layerConfigs: Map<string, LayerConfig>; // Configuration for each layer
  timeSlider: TimeSliderState;
  selectedFeatureId: string | null;
  hoveredFeatureId: string | null;
}

// ============================================================================
// Feature Collections for API Responses
// ============================================================================

export interface LanguageRangeCollection {
  type: 'FeatureCollection';
  features: LanguageRangeFeature[];
}

export interface ArchaeologicalSiteCollection {
  type: 'FeatureCollection';
  features: ArchaeologicalSiteFeature[];
}

export interface ArchaeologicalCultureCollection {
  type: 'FeatureCollection';
  features: ArchaeologicalCultureFeature[];
}

export interface CivilizationCollection {
  type: 'FeatureCollection';
  features: CivilizationFeature[];
}

export interface HistoricalRouteCollection {
  type: 'FeatureCollection';
  features: HistoricalRouteFeature[];
}

export interface MaterialCultureCollection {
  type: 'FeatureCollection';
  features: MaterialCultureFeature[];
}

// ============================================================================
// API Filter Types
// ============================================================================

export interface GeospatialFilters {
  timeStart?: number; // Filter by time period start
  timeEnd?: number; // Filter by time period end
  bbox?: string; // Bounding box as "west,south,east,north"
  familyIds?: string[]; // Filter by language families
  layerTypes?: LayerType[]; // Which layer types to fetch
  simplify?: boolean; // Apply geometry simplification
  simplifyTolerance?: number; // Turf.js simplification tolerance
}

// ============================================================================
// Utility Types
// ============================================================================

export interface BoundingBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

// ============================================================================
// Base Map Tile Types
// ============================================================================

export type BaseMapId =
  | 'plain'
  | 'osm-standard'
  | 'osm-topo'
  | 'stamen-terrain'
  | 'stamen-toner'
  | 'esri-world-topo'
  | 'esri-world-imagery'
  | 'opentopomap';

export interface BaseMapTile {
  id: BaseMapId;
  name: string;
  description: string;
  url: string;
  attribution: string;
  maxZoom?: number;
  /** Under this zoom the map draws its own land instead of asking for tiles. */
  minZoom?: number;
  /** A drawn map that can be turned dark with the page; a photograph cannot. */
  followsTheme?: boolean;
}

export const BASE_MAP_TILES: BaseMapTile[] = [
  {
    id: 'plain',
    name: 'Plain',
    description: 'Land and water, with streets once you are close',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: 'Land: <a href="https://www.naturalearthdata.com">Natural Earth</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    minZoom: 6,
    maxZoom: 19,
    followsTheme: true,
  },
  {
    id: 'osm-standard',
    name: 'Standard',
    description: 'OpenStreetMap default style',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    followsTheme: true,
  },
  {
    id: 'opentopomap',
    name: 'Topographic',
    description: 'OpenTopoMap with contour lines and elevation shading',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
    maxZoom: 17,
  },
  {
    id: 'stamen-terrain',
    name: 'Terrain',
    description: 'Stadia/Stamen terrain with hill shading and natural vegetation colors',
    url: 'https://tiles.stadiamaps.com/tiles/stamen_terrain/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://stamen.com/">Stamen Design</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18,
  },
  {
    id: 'stamen-toner',
    name: 'Toner',
    description: 'High-contrast black and white style',
    url: 'https://tiles.stadiamaps.com/tiles/stamen_toner_lite/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://stamen.com/">Stamen Design</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 20,
  },
  {
    id: 'esri-world-topo',
    name: 'ESRI Topographic',
    description: 'Esri world topographic map with detailed features',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri &mdash; Sources: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI',
    maxZoom: 19,
  },
  {
    id: 'esri-world-imagery',
    name: 'Satellite',
    description: 'Esri satellite imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri &mdash; Sources: Esri, DigitalGlobe, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN',
    maxZoom: 19,
  },
  {
    id: 'osm-topo',
    name: 'Cycle Map',
    description: 'OpenStreetMap with topographic features and cycle routes',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://www.cyclosm.org/">CyclOSM</a>',
    maxZoom: 20,
  },
];

export const DEFAULT_BASE_MAP_ID: BaseMapId = 'plain';

// ============================================================================
// Default Configurations
// ============================================================================

export const DEFAULT_LAYER_CONFIGS: LayerConfig[] = [
  {
    id: 'language-ranges',
    type: 'language-ranges',
    category: 'languages',
    name: 'Approximate Language Ranges',
    visible: false,
    opacity: 0.6,
    zIndex: 100,
    renderStyle: {
      polygon: {
        fillOpacity: 0.3,
        strokeWeight: 2,
        strokeOpacity: 0.8,
      },
    },
  },
  {
    id: 'language-range-polygons',
    type: 'language-range-polygons',
    category: 'languages',
    name: 'Language Ranges',
    visible: true,
    opacity: 0.5,
    zIndex: 90,
    renderStyle: {
      polygon: {
        fillOpacity: 0.25,
        strokeWeight: 2,
        strokeOpacity: 0.7,
      },
    },
  },
  {
    id: 'language-points',
    type: 'language-points',
    category: 'languages',
    name: 'Languages Without a Mapped Area',
    visible: true,
    opacity: 0.9,
    zIndex: 91,
    renderStyle: {
      marker: {
        size: 3,
        opacity: 0.9,
      },
    },
  },
  {
    id: 'archaeological-sites',
    type: 'archaeological-sites',
    category: 'archaeology',
    name: 'Archaeological Sites',
    visible: false,
    opacity: 0.8,
    zIndex: 200,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'archaeological-cultures',
    type: 'archaeological-cultures',
    category: 'archaeology',
    name: 'Archaeological Cultures',
    visible: false,
    opacity: 0.5,
    zIndex: 75,
    renderStyle: {
      polygon: {
        fillOpacity: 0.25,
        strokeWeight: 2,
        strokeOpacity: 0.7,
      },
    },
  },
  {
    id: 'civilizations',
    type: 'civilizations',
    category: 'civilizations',
    name: 'Civilizations',
    visible: true,
    opacity: 0.5,
    zIndex: 50,
    renderStyle: {
      polygon: {
        fillOpacity: 0.2,
        strokeWeight: 2,
        strokeOpacity: 0.6,
      },
    },
  },
  {
    id: 'routes',
    type: 'routes',
    category: 'routes',
    name: 'Historical Routes',
    visible: false,
    opacity: 0.7,
    zIndex: 150,
    renderStyle: {
      line: {
        weight: 3,
        opacity: 0.7,
      },
    },
  },
  {
    id: 'battles',
    type: 'battles',
    category: 'archaeology',
    name: 'Historical Battles',
    visible: false,
    opacity: 0.9,
    zIndex: 300,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.9,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'material-culture',
    type: 'material-culture',
    category: 'culture',
    name: 'Material Culture',
    visible: false,
    opacity: 0.7,
    zIndex: 175,
    renderStyle: {
      polygon: {
        fillOpacity: 0.25,
        strokeWeight: 1.5,
        strokeOpacity: 0.6,
      },
    },
  },
  {
    id: 'material-culture-heatmap',
    type: 'material-culture-heatmap',
    category: 'culture',
    name: 'Culture Heatmap',
    visible: false,
    opacity: 0.6,
    zIndex: 125,
    renderStyle: {
      heatmap: {
        radius: 25,
        blur: 15,
        maxZoom: 10,
        gradient: {
          0.0: 'blue',
          0.5: 'lime',
          1.0: 'red',
        },
      },
    },
  },
  {
    id: 'cuisines',
    type: 'cuisines',
    category: 'cuisines',
    name: 'World Cuisines',
    visible: false,
    opacity: 0.8,
    zIndex: 250,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'music',
    type: 'music',
    category: 'music',
    name: 'Music Traditions',
    visible: false,
    opacity: 0.8,
    zIndex: 260,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'dance',
    type: 'dance',
    category: 'dance',
    name: 'Dance Traditions',
    visible: false,
    opacity: 0.8,
    zIndex: 265,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'religions',
    type: 'religions',
    category: 'religions',
    name: 'World Religions',
    visible: false,
    opacity: 0.8,
    zIndex: 270,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'haplogroups',
    type: 'haplogroups',
    category: 'genetics',
    name: 'Haplogroup Distributions',
    visible: false,
    opacity: 0.7,
    zIndex: 90,
    renderStyle: {
      marker: {
        size: 10,
        opacity: 0.7,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'language-contacts',
    type: 'language-contacts',
    category: 'languages',
    name: 'Language Contacts',
    visible: false,
    opacity: 0.7,
    zIndex: 180,
    renderStyle: {
      line: {
        weight: 2,
        opacity: 0.7,
      },
    },
  },
  {
    id: 'genetic-linguistic-correlation',
    type: 'genetic-linguistic-correlation',
    category: 'genetics',
    name: 'Genetic-Linguistic Correlation',
    visible: false,
    opacity: 0.7,
    zIndex: 85,
    renderStyle: {
      polygon: {
        fillOpacity: 0.35,
        strokeWeight: 2,
        strokeOpacity: 0.8,
      },
    },
  },
  {
    id: 'foodway-events',
    type: 'foodway-events',
    category: 'cuisines',
    name: 'Foodway Events',
    visible: false,
    opacity: 0.8,
    zIndex: 255,
    renderStyle: {
      line: {
        weight: 3,
        opacity: 0.8,
      },
    },
  },
  {
    id: 'kinship-systems',
    type: 'kinship-systems',
    category: 'culture',
    name: 'Kinship Systems',
    visible: false,
    opacity: 0.8,
    zIndex: 275,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'architectural-styles',
    type: 'architectural-styles',
    category: 'culture',
    name: 'Architectural Styles',
    visible: false,
    opacity: 0.8,
    zIndex: 280,
    renderStyle: {
      marker: {
        size: 10,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'mythology',
    type: 'mythology',
    category: 'religions',
    name: 'Mythology & Deities',
    visible: false,
    opacity: 0.8,
    zIndex: 285,
    renderStyle: {
      marker: {
        size: 8,
        opacity: 0.8,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'ingredient-origins',
    type: 'ingredient-origins',
    category: 'cuisines',
    name: 'Ingredient Origins',
    visible: false,
    opacity: 0.8,
    zIndex: 252,
    renderStyle: {
      marker: {
        size: 6,
        opacity: 0.8,
        strokeWeight: 1.5,
      },
    },
  },
  {
    id: 'cooking-techniques',
    type: 'cooking-techniques',
    category: 'cuisines',
    name: 'Cooking Techniques',
    visible: false,
    opacity: 0.8,
    zIndex: 253,
    renderStyle: {
      marker: {
        size: 6,
        opacity: 0.8,
        strokeWeight: 1.5,
      },
    },
  },
  {
    id: 'settlements',
    type: 'settlements',
    category: 'civilizations',
    name: 'Historical Settlements',
    visible: false,
    opacity: 0.9,
    zIndex: 310,
    renderStyle: {
      marker: {
        size: 10,
        opacity: 0.9,
        strokeWeight: 2,
      },
    },
  },
  {
    id: 'density-heatmap',
    type: 'density-heatmap',
    category: 'languages',
    name: 'Density Heatmap',
    visible: false,
    opacity: 0.6,
    zIndex: 80,
    renderStyle: {
      heatmap: {
        radius: 20,
        blur: 15,
        maxZoom: 12,
        gradient: {
          0.0: '#0000ff',
          0.25: '#00ffff',
          0.5: '#00ff00',
          0.75: '#ffff00',
          1.0: '#ff0000',
        },
      },
    },
  },
  {
    id: 'urheimat-hypotheses',
    type: 'urheimat-hypotheses',
    category: 'languages',
    name: 'Urheimat Hypotheses',
    visible: false,
    opacity: 0.6,
    zIndex: 95,
    renderStyle: {
      polygon: {
        fillOpacity: 0.35,
        strokeWeight: 2,
        strokeOpacity: 0.8,
      },
    },
  },
  {
    id: 'rivers-and-waters',
    type: 'rivers-and-waters',
    category: 'geography',
    name: 'Rivers & Water Features',
    visible: false,
    opacity: 0.8,
    zIndex: 45,
    renderStyle: {
      line: {
        weight: 3,
        opacity: 0.8,
      },
    },
  },
];

// ============================================================================
// Layer Presets
// ============================================================================

export interface LayerPreset {
  id: string;
  name: string;
  description: string;
  layers: string[]; // Layer IDs to enable
}

// ============================================================================
// Map Bookmark Types
// ============================================================================

export interface MapBookmark {
  id: string;
  name: string;
  description?: string;
  // Map viewport
  center: { lat: number; lng: number };
  zoom: number;
  // Layer state
  activeLayers: string[];
  layerOpacities?: Record<string, number>;
  // Time state
  year?: number;
  // Base map
  baseMapId?: BaseMapId;
  // Metadata
  isBuiltIn: boolean;
  createdAt?: number; // epoch ms, only for user bookmarks
}

export const VIEW_PRESETS: MapBookmark[] = [
  {
    id: 'ancient-near-east',
    name: 'Ancient Near East',
    description: 'Mesopotamia, Egypt, and the Levant in the Bronze Age',
    center: { lat: 33.0, lng: 44.0 },
    zoom: 5,
    activeLayers: ['civilizations', 'settlements', 'archaeological-sites', 'routes'],
    year: -2000,
    isBuiltIn: true,
  },
  {
    id: 'classical-mediterranean',
    name: 'Classical Mediterranean',
    description: 'Greek and Roman civilizations around the Mediterranean',
    center: { lat: 38.0, lng: 18.0 },
    zoom: 5,
    activeLayers: ['civilizations', 'settlements', 'routes', 'battles', 'language-ranges'],
    year: -300,
    isBuiltIn: true,
  },
  {
    id: 'silk-road',
    name: 'Silk Road',
    description: 'The great trade routes connecting East and West',
    center: { lat: 38.0, lng: 65.0 },
    zoom: 4,
    activeLayers: ['routes', 'settlements', 'cuisines', 'material-culture'],
    year: 200,
    isBuiltIn: true,
  },
  {
    id: 'pre-columbian-americas',
    name: 'Pre-Columbian Americas',
    description: 'Civilizations of the Americas before European contact',
    center: { lat: 15.0, lng: -90.0 },
    zoom: 4,
    activeLayers: ['civilizations', 'settlements', 'archaeological-sites', 'language-ranges'],
    year: 1400,
    isBuiltIn: true,
  },
  {
    id: 'ancient-india',
    name: 'Ancient India',
    description: 'Indus Valley and classical Indian civilizations',
    center: { lat: 25.0, lng: 78.0 },
    zoom: 5,
    activeLayers: ['civilizations', 'settlements', 'religions', 'language-ranges', 'routes'],
    year: -500,
    isBuiltIn: true,
  },
  {
    id: 'bronze-age-europe',
    name: 'Bronze Age Europe',
    description: 'European cultures during the Bronze Age',
    center: { lat: 48.0, lng: 15.0 },
    zoom: 5,
    activeLayers: ['archaeological-cultures', 'archaeological-sites', 'material-culture', 'routes'],
    year: -1500,
    isBuiltIn: true,
  },
  {
    id: 'song-dynasty-china',
    name: 'Song Dynasty China',
    description: 'China during the Song Dynasty golden age',
    center: { lat: 32.0, lng: 115.0 },
    zoom: 5,
    activeLayers: ['civilizations', 'settlements', 'routes', 'cuisines', 'cooking-techniques'],
    year: 1100,
    isBuiltIn: true,
  },
  {
    id: 'west-african-empires',
    name: 'West African Empires',
    description: 'Ghana, Mali, and Songhai empires',
    center: { lat: 14.0, lng: -5.0 },
    zoom: 5,
    activeLayers: ['civilizations', 'settlements', 'routes', 'language-ranges', 'religions'],
    year: 1300,
    isBuiltIn: true,
  },
  {
    id: 'polynesian-triangle',
    name: 'Polynesian Triangle',
    description: 'Austronesian migration across the Pacific',
    center: { lat: -15.0, lng: -155.0 },
    zoom: 4,
    activeLayers: ['language-ranges', 'routes', 'settlements', 'cuisines'],
    year: 1000,
    isBuiltIn: true,
  },
  {
    id: 'viking-age',
    name: 'Viking Age',
    description: 'Norse expansion across Europe and the North Atlantic',
    center: { lat: 58.0, lng: 5.0 },
    zoom: 4,
    activeLayers: ['civilizations', 'settlements', 'routes', 'battles', 'language-ranges'],
    year: 900,
    isBuiltIn: true,
  },
];

export const LAYER_PRESETS: LayerPreset[] = [
  {
    id: 'linguistic-atlas',
    name: 'Linguistic Atlas',
    description: 'Language ranges, writing systems, and related archaeology',
    layers: ['language-ranges', 'language-range-polygons', 'language-points', 'archaeological-sites', 'archaeological-cultures'],
  },
  {
    id: 'political-history',
    name: 'Political History',
    description: 'Civilizations, battles, and conquest routes',
    layers: ['civilizations', 'battles', 'routes', 'rivers-and-waters'],
  },
  {
    id: 'cultural-diffusion',
    name: 'Cultural Diffusion',
    description: 'Music, religions, cuisines, and material culture',
    layers: ['cuisines', 'music', 'dance', 'religions', 'mythology', 'material-culture', 'material-culture-heatmap', 'foodway-events', 'kinship-systems', 'architectural-styles', 'ingredient-origins', 'cooking-techniques'],
  },
  {
    id: 'trade-economy',
    name: 'Trade & Economy',
    description: 'Trade routes, material culture, and cuisine regions',
    layers: ['routes', 'cuisines', 'material-culture', 'foodway-events', 'ingredient-origins', 'cooking-techniques'],
  },
  {
    id: 'deep-history',
    name: 'Deep History',
    description: 'Urheimat hypotheses, archaeological sites, and language ranges',
    layers: ['urheimat-hypotheses', 'archaeological-sites', 'language-ranges'],
  },
  {
    id: 'genetic-linguistic',
    name: 'Genetic-Linguistic',
    description: 'Haplogroup distributions overlaid with language family ranges',
    layers: ['language-ranges', 'language-range-polygons', 'haplogroups', 'genetic-linguistic-correlation'],
  },
  {
    id: 'all-layers',
    name: 'All Layers',
    description: 'Show everything',
    layers: [], // Special: empty means show all
  },
];
