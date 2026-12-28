import { Suspense, lazy, useState, useEffect, useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  X,
  Filter,
  ChevronDown,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseShareableState, useAddressChange, useShareableState } from "@/hooks/useShareableState";
import { useVisualization } from "@/contexts/VisualizationContext";
import { LanguageFamilyVisualization } from "@/components/LanguageFamilyVisualization";
import { useDockedMenu, useNarrow } from "@/components/SiteHeader";
import { PartBoundary } from "@/components/shared/PartBoundary";
import { AppSidebar } from "@/components/AppSidebar";
import {
  loadRecentlyViewed,
  recordRecentlyViewed,
  saveRecentlyViewed,
} from "@/lib/culture-discovery-utils";
import { ADAPTERS, getVisualization } from "@/lib/visualization/adapters/registry";
import { compatibleAdapters } from "@/lib/visualization/adapters/compatibility";
import RealTimeProgress from "@/components/real-time-progress";
import { recordPath } from "@/lib/record";
import ScrapingStatusBar, { pollJobs } from "@/components/scraping-status-bar";
import type { ScrapingJob } from "@contracts/types";
import type { ViewMode } from "@/lib/visualization/types";

// Each tool comes when it is opened
const WordComparisonPanel = lazy(() => import("@/components/word-comparison"));
const LinguisticDistanceAnalyzer = lazy(() => import("@/components/linguistic-distance-analyzer"));
const PhonologyPanel = lazy(() => import("@/components/phonology-panel"));
const GrammarPanel = lazy(() => import("@/components/grammar-panel"));
const WritingSystemsPanel = lazy(() => import("@/components/writing-systems-panel"));
const VerbParadigmsPanel = lazy(() => import("@/components/verb-paradigms-panel"));
const WhatGoesTogether = lazy(() => import("@/components/what-goes-together"));
const DataOverview = lazy(() => import("@/pages/data-overview"));
const MesopotamiaPage = lazy(() => import("@/pages/mesopotamia"));
const CultureDiscoveryFeed = lazy(() => import("@/components/culture-discovery-feed"));
const UnifiedExplorer = lazy(() => import("@/components/explorer/UnifiedExplorer"));
const TextAnalyzer = lazy(() => import("@/pages/text-analyzer"));
const WordEtymology = lazy(() => import("@/pages/word-etymology"));

/** The views that the status and region filters act on. */
const FILTERED_VIEWS = new Set<ViewMode>(["tree", "network", "timeline"]);

export default function Dashboard() {
  const [, navigate] = useLocation();
  const [initialUrlState] = useState(() => parseShareableState());

  // Links made before a language had a page of its own
  useEffect(() => {
    if (initialUrlState.langDetail) navigate(recordPath("language", initialUrlState.langDetail), { replace: true });
  }, [initialUrlState, navigate]);

  const narrow = useNarrow();
  const docked = useDockedMenu();
  const [activeSection, setActiveSection] = useState<string | null>(
    initialUrlState.panel ?? null
  );
  const [etymologyWord, setEtymologyWord] = useState<string>("");
  const [etymologyLanguage, setEtymologyLanguage] = useState<string>("");
  const [exploreInitialAdapterId, setExploreInitialAdapterId] = useState<string | undefined>(undefined);
  const [topLevelAdapterId, setTopLevelAdapterId] = useState<string>("language-families");

  const handleSelectCulture = useCallback((cultureId: string) => {
    saveRecentlyViewed(recordRecentlyViewed(cultureId, loadRecentlyViewed()));
    navigate(recordPath("culture-profile", cultureId));
  }, [navigate]);

  const { state: vizState, updateFilters, setView, setCurrentYear, setIsPlaying } = useVisualization();
  // The place a link brought the reader to stays in the address, beside the mark on it
  const [{ lat, lng, zoom }, setSpot] = useState(initialUrlState);

  // A link to another part of the atlas, or a step back to one, is read as if the page were opened there
  const [visit, setVisit] = useState(0);
  useAddressChange(() => {
    const asked = parseShareableState();
    if (asked.langDetail) return navigate(recordPath("language", asked.langDetail), { replace: true });
    setActiveSection(asked.panel ?? null);
    if (!asked.panel) setView(asked.view ?? "map");
    updateFilters({ status: asked.filterStatus ?? [], region: asked.filterRegion ?? "", searchQuery: asked.searchQuery ?? "" });
    if (asked.year !== undefined) setCurrentYear(asked.year);
    setIsPlaying(false);
    setSpot(asked);
    setEtymologyWord("");
    setEtymologyLanguage("");
    setVisit((before) => before + 1);
  });

  // Adapters compatible with the current top-level visualization, used to
  // populate the dataset selector and to auto-fallback when the user picks a
  // view incompatible with the currently-selected dataset.
  const topLevelCompatibleAdapters = useMemo(() => {
    const viz = getVisualization(vizState.currentView);
    if (!viz) return ADAPTERS;
    return compatibleAdapters(viz, ADAPTERS);
  }, [vizState.currentView]);

  useEffect(() => {
    if (!topLevelCompatibleAdapters.some((a) => a.id === topLevelAdapterId)) {
      setTopLevelAdapterId("language-families");
    }
  }, [topLevelCompatibleAdapters, topLevelAdapterId]);

  const handleNavigateToEtymology = useCallback((word: string, language: string) => {
    setEtymologyWord(word);
    setEtymologyLanguage(language);
    setActiveSection('word-etymology');
  }, []);

  // Build shareable state and sync to URL
  const shareableState = useMemo(() => (activeSection ? { panel: activeSection } : {
    view: vizState.currentView,
    selectedLanguages: Array.from(vizState.selectedLanguageIds),
    selectedFamilies: Array.from(vizState.selectedFamilyIds),
    searchQuery: vizState.filters.searchQuery,
    filterStatus: vizState.filters.status,
    filterRegion: vizState.filters.region,
    year: vizState.temporal.currentYear,
    lat, lng, zoom,
  }), [lat, lng, zoom, vizState.currentView, vizState.selectedLanguageIds, vizState.selectedFamilyIds, vizState.filters.searchQuery, vizState.filters.status, vizState.filters.region, vizState.temporal.currentYear, activeSection]);

  useShareableState(shareableState);

  // Fetch scraping jobs for progress tracking
  const { data: scrapingJobs = [] } = useQuery<ScrapingJob[]>({
    queryKey: ['/api/scraping-jobs'],
    refetchInterval: pollJobs,
  });

  const ofDataset = !activeSection && FILTERED_VIEWS.has(vizState.currentView);
  const activeJobs = scrapingJobs.filter(job => job.status === 'running' || job.status === 'pending');

  return (
    <div className="flex h-[calc(100dvh-3.0625rem)] flex-col overflow-hidden bg-surface">
      {/* Dataset and filters, for the views that heed them */}
      {ofDataset && <div className="bg-card border-b border-border flex-shrink-0 z-40">
        <div className="flex items-center gap-3 h-9 px-4 text-sm overflow-x-auto whitespace-nowrap [&>*]:flex-shrink-0">
          {/* Dataset selector — filtered to adapters compatible with the current view */}
          <span className="text-xs text-muted-foreground">Data</span>
          <Select
            value={topLevelAdapterId}
            onValueChange={(value) => setTopLevelAdapterId(value)}
          >
            <SelectTrigger aria-label="Data" className="w-auto h-6 border border-border shadow-none hover:bg-accent text-foreground gap-1 px-2 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {topLevelCompatibleAdapters.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {topLevelAdapterId === "language-families" && (
            <>
          <div className="h-3 w-px bg-muted" aria-hidden="true" />
          <Filter className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" aria-hidden="true" />

          {/* Status filter popover */}
          <Popover>
            <PopoverTrigger asChild>
              <button className="flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-accent text-foreground transition-colors text-xs">
                <span>Status</span>
                {vizState.filters.status.length > 0 && (
                  <span className="bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded-full font-medium">
                    {vizState.filters.status.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent aria-label="Status" className="w-52 p-3" align="start">
              <div className="space-y-2">
                {[
                  { id: "living", label: "Living" },
                  { id: "endangered", label: "Endangered" },
                  { id: "extinct", label: "Extinct" },
                                  ].map((option) => (
                  <div key={option.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`filter-status-${option.id}`}
                      checked={vizState.filters.status.includes(option.id)}
                      onCheckedChange={(checked) => {
                        const newStatus = checked
                          ? [...vizState.filters.status, option.id]
                          : vizState.filters.status.filter((s: string) => s !== option.id);
                        updateFilters({ status: newStatus });
                      }}
                    />
                    <label htmlFor={`filter-status-${option.id}`} className="text-sm text-foreground cursor-pointer">
                      {option.label}
                    </label>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          {/* Region filter */}
          <Select
            value={vizState.filters.region || "all-regions"}
            onValueChange={(value) => updateFilters({ region: value === "all-regions" ? "" : value })}
          >
            <SelectTrigger aria-label="Region" className="w-auto h-6 border-0 shadow-none hover:bg-accent text-foreground gap-1 px-2 text-xs">
              <SelectValue placeholder="All Regions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all-regions">All Regions</SelectItem>
              {["Africa", "Australia", "Eurasia", "North America", "Papunesia", "South America"].map((region) => (
                <SelectItem key={region} value={region}>{region}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Active filter pills */}
          {(vizState.filters.status.length > 0 || vizState.filters.region) && (
            <>
              <div className="h-3 w-px bg-muted" />
              {vizState.filters.status.map((s: string) => (
                <span
                  key={s}
                  className="inline-flex items-center gap-1 bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded-full"
                >
                  {s}
                  <button
                    onClick={() => updateFilters({ status: vizState.filters.status.filter((x: string) => x !== s) })}
                    className="hover:text-primary"
                    aria-label={`Remove ${s} filter`}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
              {vizState.filters.region && (
                <span className="inline-flex items-center gap-1 bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded-full">
                  {vizState.filters.region}
                  <button
                    onClick={() => updateFilters({ region: "" })}
                    className="hover:text-foreground"
                    aria-label="Remove region filter"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              )}
              <button
                onClick={() => updateFilters({ status: [], region: "" })}
                className="text-[10px] text-muted-foreground hover:text-foreground"
              >
                Clear all
              </button>
            </>
          )}
            </>
          )}
        </div>
      </div>}

      {/* Main layout: sidebar + content */}
      <div className="relative flex-1 flex min-h-0">
        {docked && !narrow && <AppSidebar className="w-56" />}

        {/* Main content area */}
        <main id="page" tabIndex={-1} className="flex-1 flex flex-col min-h-0 min-w-0 outline-none" role="main">
          {/* Scraping Progress */}
          {activeJobs.length > 0 && (
            <div className="px-4 pt-3 flex-shrink-0">
              <RealTimeProgress activeJobs={activeJobs} />
            </div>
          )}

          {/* Content area — render active section, panel, or visualization */}
          <div className="flex-1 min-h-0">
            <PartBoundary key={`${activeSection ?? vizState.currentView}-${visit}`}>
            <Suspense fallback={<div role="status" aria-label="Loading" />}>
            {activeSection === 'text-analyzer' ? (
              <TextAnalyzer embedded onNavigateToEtymology={handleNavigateToEtymology} />
            ) : activeSection === 'word-etymology' ? (
              <WordEtymology key={`${etymologyWord}-${etymologyLanguage}`} embedded initialWord={etymologyWord} initialLanguage={etymologyLanguage} />
            ) : activeSection === 'comparison' ? (
              <div className="h-full overflow-y-auto bg-background"><WordComparisonPanel /></div>
            ) : activeSection === 'distance' ? (
              <div className="h-full overflow-y-auto bg-background"><LinguisticDistanceAnalyzer /></div>
            ) : activeSection === 'phonology' ? (
              <div className="h-full overflow-y-auto bg-background"><PhonologyPanel /></div>
            ) : activeSection === 'grammar' ? (
              <div className="h-full overflow-y-auto bg-background"><GrammarPanel /></div>
            ) : activeSection === 'writing' ? (
              <WritingSystemsPanel isOpen={true} onClose={() => setActiveSection(null)} embedded />
            ) : activeSection === 'verbs' ? (
              <div className="h-full overflow-y-auto bg-background"><VerbParadigmsPanel /></div>
            ) : activeSection === 'correlation' ? (
              <div className="h-full overflow-y-auto bg-background"><WhatGoesTogether /></div>
            ) : activeSection === 'mesopotamia' ? (
              <div className="h-full overflow-y-auto bg-background"><MesopotamiaPage /></div>
            ) : activeSection === 'explore' ? (
              <UnifiedExplorer initialAdapterId={exploreInitialAdapterId} />
            ) : activeSection === 'data-overview' ? (
              <DataOverview />
            ) : activeSection === 'discover' ? (
              <CultureDiscoveryFeed onSelectCulture={handleSelectCulture} />
            ) : !ofDataset || topLevelAdapterId === 'language-families' ? (
              <LanguageFamilyVisualization onLanguageSelect={(id) => navigate(recordPath("language", id))} />
            ) : (
              <UnifiedExplorer
                key={`${topLevelAdapterId}-${vizState.currentView}`}
                initialAdapterId={topLevelAdapterId}
                initialVizId={vizState.currentView}
                hidePicker
              />
            )}
            </Suspense>
            </PartBoundary>
          </div>
        </main>
      </div>

      {/* Scraping Status Bar */}
      <ScrapingStatusBar />
    </div>
  );
}
