import { Route, Redirect, Switch, useLocation, useSearch } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VisualizationProvider } from "@/contexts/VisualizationContext";
import { I18nProvider } from "@/contexts/I18nContext";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import TextAnalyzer from "@/pages/text-analyzer";
import WordEtymology from "@/pages/word-etymology";
import StoriesPage from "@/pages/stories";
import EmbedPage from "@/pages/embed";
import ContributePage from "@/pages/contribute";
import QuizPage from "@/pages/quiz";
import SharedQuizResultPage from "@/pages/shared-quiz-result";
import ScraperDashboard from "@/pages/scraper-dashboard";
import DataExplorer from "@/pages/data-explorer";
import CivilizationTimeline from "@/pages/civilization-timeline";
import MesopotamiaPage from "@/pages/mesopotamia";
import CultureProfileReportPage from "@/pages/culture-profile-report";
import EntityPage from "@/pages/entity";
// Advanced/experimental graph research console — intentionally NOT linked from the
// primary navigation; reachable only via its direct route (US-011).
import AdvancedToolsPage from "@/pages/advanced-tools";
import CollectionsPage, { SharedCollectionPage } from "@/pages/collections";
import AiReviewPage from "@/pages/ai-review";
import AncestryPage from "@/pages/ancestry";
import HypothesesPage from "@/pages/hypotheses";
import AroundPage from "@/pages/around";
import ImmersivePage from "@/pages/immersive";
import EndangeredLanguagesPage from "@/pages/endangered-languages";
import LivingDatasetPage from "@/pages/living-dataset";
import { OfflineIndicator } from "@/components/OfflineIndicator";

/** The atlas has a bar of its own, and an embed sits in someone else's page. */
const BARE = new Set(["/", "/embed"]);

function Router() {
  const [path] = useLocation();
  return (
    <VisualizationProvider key={path}>
      {BARE.has(path) ? <Pages /> : (
        <>
          <SiteHeader />
          <main id="page" className="min-h-[calc(100dvh-3.0625rem)] bg-background text-foreground"><Pages /></main>
        </>
      )}
    </VisualizationProvider>
  );
}

function Pages() {
  return (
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
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <TooltipProvider>
          <Toaster />
          <OfflineIndicator />
          <Router />
        </TooltipProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

export default App;
