import { useMemo, Suspense, lazy } from 'react';
import { recordPath } from '@/lib/record';
import { useQuery } from '@tanstack/react-query';
import { NamesMissing } from "@/components/shared/NamesMissing";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { Loader2 } from 'lucide-react';
import { VisualizationProvider, useVisualization } from '../contexts/VisualizationContext';
import {
  transformToTreeData,
  withFamilyless,
  transformToTimelineData,
  transformToMapData,
} from '../lib/visualization/data-transformers';
import type { ViewMode } from '../lib/visualization/types';
import type { Language, LanguageFamilyWithChildren } from '@contracts/types';

const LanguageTreeView = lazy(() =>
  import('../components/visualizations/LanguageTreeView').then((m) => ({ default: m.LanguageTreeView }))
);
const LanguageNetworkView = lazy(() =>
  import('../components/visualizations/LanguageNetworkView').then((m) => ({ default: m.LanguageNetworkView }))
);
const LanguageTimelineView = lazy(() =>
  import('../components/visualizations/LanguageTimelineView').then((m) => ({ default: m.LanguageTimelineView }))
);
const EnhancedLanguageMapView = lazy(() =>
  import('../components/visualizations/EnhancedLanguageMapView').then((m) => ({ default: m.EnhancedLanguageMapView }))
);
const TopographicMapView = lazy(() =>
  import('../components/visualizations/TopographicMapView').then((m) => ({ default: m.TopographicMapView }))
);
const CrossDomainExplorer = lazy(() =>
  import('../components/visualizations/CrossDomainExplorer').then((m) => ({ default: m.CrossDomainExplorer }))
);

/** An embed has no room for a record, so its page opens beside the site it is embedded in. */
const openLanguage = (id: string) => window.open(recordPath('language', id), '_blank', 'noopener');

const TITLES: Record<string, string> = { tree: 'Language families', network: 'The network of language families', timeline: 'Languages through time', map: 'Map of languages', 'map-3d': 'Map of languages in 3D', explorer: 'Connections' };
const VALID_VIEWS: ViewMode[] = ['tree', 'network', 'timeline', 'map', 'map-3d', 'explorer'];
/** These draw the families themselves; the others load what they show. */
const OF_FAMILIES: ViewMode[] = ['tree', 'network', 'timeline'];

function getEmbedParams() {
  const params = new URLSearchParams(window.location.search);
  const view = (params.get('view') || 'tree') as ViewMode;
  const theme = params.get('theme') || 'light';
  return {
    view: VALID_VIEWS.includes(view) ? view : 'tree',
    theme: theme === 'dark' ? 'dark' : 'light',
    // A map of other things than languages is no map of languages
    title: view.startsWith('map') && params.has('layers') && !params.get('layers')!.includes('language-') ? 'Map' : undefined,
  };
}

function EmbedContent() {
  const { view, theme, title } = useMemo(getEmbedParams, []);
  const { state, setView } = useVisualization();

  // Set view on mount
  useMemo(() => {
    if (state.currentView !== view) {
      setView(view);
    }
  }, [view]);

  const enabled = OF_FAMILIES.includes(view);
  const { data: families, isLoading, error, refetch } = useQuery<LanguageFamilyWithChildren[]>({
    queryKey: ['/api/language-families/tree'],
    enabled,
  });
  const { data: languages, isPending, errorUpdateCount } = useQuery<Language[]>({ queryKey: ['/api/languages'], enabled });
  // Once it has failed, asking again goes on beside what is drawn
  const counting = enabled && isPending && errorUpdateCount === 0;
  const familyTree = useMemo(() => families && withFamilyless(families, languages ?? []), [families, languages]);

  const treeData = useMemo(() => {
    if (!familyTree) return [];
    return transformToTreeData(familyTree, state.filters);
  }, [familyTree, state.filters]);

  const timelineData = useMemo(() => {
    if (!familyTree) return [];
    return transformToTimelineData(familyTree, state.filters, state.viewSettings.timeline.groupBy);
  }, [familyTree, state.filters, state.viewSettings.timeline.groupBy]);

  const isDark = theme === 'dark';

  if (isLoading || counting) {
    return (
      <div className="w-full h-full flex items-center justify-center" role="status" aria-label="Loading the languages">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  if (error) return <LoadFailed page what="The languages" retry={refetch} className="h-full" />;
  if (enabled && (!familyTree || familyTree.length === 0)) {
    return (
      <div className="w-full h-full flex items-center justify-center text-sm text-muted-foreground">
        There are no languages to show.
      </div>
    );
  }

  return (
    <div className={`w-full h-full flex flex-col bg-card text-foreground ${isDark ? 'dark' : ''}`}>
      <h1 className="border-b px-4 py-2 text-lg">{title ?? TITLES[view]}</h1>
      {enabled && <NamesMissing what="The languages with no known family" />}
      <div className="flex-1 min-h-0">
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          }
        >
          {view === 'tree' && (
            <div className="w-full h-full">
              <LanguageTreeView treeData={treeData} onNodeClick={openLanguage} />
            </div>
          )}
          {view === 'network' && (
            <div className="w-full h-full">
              <LanguageNetworkView treeData={treeData} onNodeClick={openLanguage} />
            </div>
          )}
          {view === 'timeline' && (
            <div className="w-full h-full">
              <LanguageTimelineView timelineData={timelineData} onEventClick={openLanguage} />
            </div>
          )}
          {view === 'map' && (
            <div className="w-full h-full">
              <EnhancedLanguageMapView />
            </div>
          )}
          {view === 'map-3d' && (
            <div className="w-full h-full">
              <TopographicMapView />
            </div>
          )}
          {view === 'explorer' && (
            <div className="w-full h-full">
              <CrossDomainExplorer />
            </div>
          )}
        </Suspense>
      </div>
      {/* Attribution bar */}
      <div className={`flex items-center justify-between gap-4 px-4 py-1.5 text-xs border-t ${isDark ? 'bg-card border-border text-muted-foreground' : 'bg-surface-variant border-border text-muted-foreground'}`}>
        <span>{view === 'explorer' || title ? 'From the records of Pinakes' : 'Languages and families after Glottolog, with other sources named on each record'}</span>
        <a href="/" target="_blank" rel="noopener" className="shrink-0 py-1 underline underline-offset-4">Open in Pinakes</a>
      </div>
    </div>
  );
}

export default function EmbedPage() {
  return (
    <VisualizationProvider>
      <main className="h-screen w-full">
        <EmbedContent />
      </main>
    </VisualizationProvider>
  );
}
