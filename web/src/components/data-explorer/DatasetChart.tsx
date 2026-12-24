import './viz.css';
import { useMemo, type ReactNode } from 'react';
import type { View } from '@/lib/data-explorer/models';
import { VIEWS, type ChartType, type LanguageName, type Row } from '@/lib/data-explorer/views';
import { ChordChart } from './ChordChart';
import { HeatmapChart } from './HeatmapChart';
import { MapChart } from './MapChart';
import { NetworkChart } from './NetworkChart';
import { SankeyChart } from './SankeyChart';
import { TimelineChart } from './TimelineChart';
import { TreeChart } from './TreeChart';
import { TreemapChart } from './TreemapChart';

function chartFor(view: View): ReactNode {
  const { model } = view;
  switch (model.kind) {
    case 'sankey': return <SankeyChart view={{ ...view, model }} />;
    case 'chord': return <ChordChart view={{ ...view, model }} />;
    case 'treemap': return <TreemapChart view={{ ...view, model }} />;
    case 'tree': return <TreeChart view={{ ...view, model }} />;
    case 'network': return <NetworkChart view={{ ...view, model }} />;
    case 'heatmap': return <HeatmapChart view={{ ...view, model }} />;
    case 'map': return <MapChart view={{ ...view, model }} />;
    case 'timeline': return <TimelineChart view={{ ...view, model }} />;
  }
}

interface DatasetChartProps {
  datasetId: string;
  type: ChartType;
  rows: Row[];
  languageName: LanguageName;
}

export default function DatasetChart({ datasetId, type, rows, languageName }: DatasetChartProps) {
  const chart = useMemo(() => {
    const view = VIEWS[datasetId][type]!(rows, languageName);
    return { caption: view.caption, body: chartFor(view) };
  }, [datasetId, type, rows, languageName]);
  return (
    <figure className="viz m-0 p-4" data-testid={`explore-${type}`}>
      <figcaption className="max-w-prose pb-3 text-sm text-[var(--viz-ink-2)]">{chart.caption}</figcaption>
      {chart.body}
    </figure>
  );
}
