import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Route, Redirect, Switch, useLocation, useSearch } from "wouter";
import { DockedMenu, SiteHeader } from "@/components/SiteHeader";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VisualizationProvider } from "@/contexts/VisualizationContext";
import { PartBoundary } from "@/components/shared/PartBoundary";
import NotFound from "@/pages/not-found";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import { PageStatus } from "@/components/shared/PageStatus";
import { useTabTitle } from "@/lib/page-titles";

// Each page comes when it is asked for, so that nobody waits for all of them
const Dashboard = lazy(() => import("@/pages/dashboard"));
const TextAnalyzer = lazy(() => import("@/pages/text-analyzer"));
const WordEtymology = lazy(() => import("@/pages/word-etymology"));
const StoriesPage = lazy(() => import("@/pages/stories"));
const EmbedPage = lazy(() => import("@/pages/embed"));
const ContributePage = lazy(() => import("@/pages/contribute"));
const QuizPage = lazy(() => import("@/pages/quiz"));
const SharedQuizResultPage = lazy(() => import("@/pages/shared-quiz-result"));
const ScraperDashboard = lazy(() => import("@/pages/scraper-dashboard"));
const DataExplorer = lazy(() => import("@/pages/data-explorer"));
const CivilizationTimeline = lazy(() => import("@/pages/civilization-timeline"));
const MesopotamiaPage = lazy(() => import("@/pages/mesopotamia"));
const CultureProfileReportPage = lazy(() => import("@/pages/culture-profile-report"));
const EntityPage = lazy(() => import("@/pages/entity"));
// Advanced/experimental graph research console — intentionally NOT linked from the
// primary navigation; reachable only via its direct route (US-011).
const AdvancedToolsPage = lazy(() => import("@/pages/advanced-tools"));
const CollectionsPage = lazy(() => import("@/pages/collections"));
const SharedCollectionPage = lazy(() => import("@/pages/collections").then((page) => ({ default: page.SharedCollectionPage })));
const AiReviewPage = lazy(() => import("@/pages/ai-review"));
const AncestryPage = lazy(() => import("@/pages/ancestry"));
const HypothesesPage = lazy(() => import("@/pages/hypotheses"));
const AroundPage = lazy(() => import("@/pages/around"));
const ImmersivePage = lazy(() => import("@/pages/immersive"));
const EndangeredLanguagesPage = lazy(() => import("@/pages/endangered-languages"));
const LivingDatasetPage = lazy(() => import("@/pages/living-dataset"));

/** The page a link led to, by name, once it is there. The link is gone with the page it was on, so the new page takes the focus. */
function useArrival(path: string) {
  const [name, setName] = useState("");
  const from = useRef(path);
  useEffect(() => {
    if (from.current === path) return;
    from.current = path;
    const timer = window.setTimeout(() => {
      setName(document.title.split(" | ")[0]);
      if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [path]);
  return name;
}

function Router() {
  const [path] = useLocation();
  useTabTitle();
  const arrived = useArrival(path);
  const [docked, setDocked] = useState(true);
  return (
    <DockedMenu.Provider value={docked}>
      <p role="status" className="sr-only">{arrived}</p>
      {/* An embed sits in someone else's page */}
      {path !== "/embed" && <SiteHeader docked={docked} onDock={setDocked} />}
      <VisualizationProvider key={path}>
        {/* The atlas marks its own main part, which the menu stands beside */}
        {path === "/" || path === "/embed" ? <Pages /> : <main id="page" tabIndex={-1} className="outline-none min-h-[calc(100dvh-3.0625rem)] bg-background text-foreground"><Pages /></main>}
      </VisualizationProvider>
    </DockedMenu.Provider>
  );
}

function Pages() {
  const [path] = useLocation();
  return (
    <PartBoundary key={path}>
    <Suspense fallback={<div className="min-h-[60dvh]" role="status" aria-label="Loading the page" />}>
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/explore" component={DataExplorer} />
      <Route path="/embed" component={EmbedPage} />
      <Route path="/text-analyzer"><TextAnalyzer /></Route>
      <Route path="/word-etymology"><WordEtymology key={useSearch()} /></Route>
      <Route path="/stories" component={StoriesPage} />
      <Route path="/stories/:id" component={StoriesPage} />
      <Route path="/quiz" component={QuizPage} />
      <Route path="/contribute" component={ContributePage} />
      {/* Read-only shared quiz result (US-007) — score summary embedded in the token. */}
      <Route path="/shared/quiz/:token" component={SharedQuizResultPage} />
      <Route path="/scraper" component={ScraperDashboard} />
      <Route path="/civilization-timeline" component={CivilizationTimeline} />
      <Route path="/mesopotamia" component={MesopotamiaPage} />
      <Route path="/culture-profile/:id/report" component={CultureProfileReportPage} />
      {/* Canonical, citable per-entity URLs (US-009) — one permanent route for every
          major entity type; resolves via /api/entity/:domain/:id, 404s gracefully. */}
      <Route path="/entity/:domain/:id" component={EntityPage} />
      <Route path="/explorer"><Redirect to="/explore" replace /></Route>
      <Route path="/advanced-tools" component={AdvancedToolsPage} />
      {/* Collaborative collections (US-007) — list/detail + read-only share view. */}
      <Route path="/collections" component={CollectionsPage} />
      <Route path="/collections/:id" component={CollectionsPage} />
      <Route path="/shared/collection/:token" component={SharedCollectionPage} />
      {/* AI-extraction review queue (US-009) — accept/edit/reject AI drafts. */}
      <Route path="/ai-review" component={AiReviewPage} />
      {/* DNA-to-culture ancestry mapper (US-001) — in-browser raw-DNA parsing +
          haplogroup inference; only haplogroup ids are sent to /api/ancestry/map. */}
      <Route path="/ancestry" component={AncestryPage} />
      {/* Automated hypothesis & site-location generation (US-007) — generated,
          speculative leads: shared-ancestry clusters + predicted undiscovered-site
          regions rendered as map overlays with uncertainty. */}
      <Route path="/hypotheses" component={HypothesesPage} />
      <Route path="/around" component={AroundPage} />
      <Route path="/ar-history"><Redirect to="/around" replace /></Route>
      {/* Immersive globe & virtual museum (US-009) — WebGL2/WebXR feature-detected
          three-way toggle (flat map / 3D globe fly-through / artifact gallery);
          degrades to the flat map without WebGL2. */}
      <Route path="/immersive" component={ImmersivePage} />
      {/* Endangered-language dashboard & field-research workflow (US-010) —
          preservation-status aggregation over the corpus + attributed, sourced field
          updates that ride the contribution pipeline and are logged to the changelog. */}
      <Route path="/endangered-languages" component={EndangeredLanguagesPage} />
      {/* Living dataset: discovery ingestion & DOI snapshots (US-011, speculative) —
          freshness/versioning dashboard, a scheduled culture-scrape ingestion pass
          (→ review queue), and an annual versioned-release cadence with DOIs. */}
      <Route path="/living-dataset" component={LivingDatasetPage} />
      <Route component={NotFound} />
    </Switch>
    </Suspense>
    </PartBoundary>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <OfflineIndicator />
        <PageStatus />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
