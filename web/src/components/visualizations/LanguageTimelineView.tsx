import { familyLabel } from '@/lib/visualization/family-outline';
import { useMemo } from 'react';
import { LaneTimeline, groupSpans, type Span, type SpanGroup } from '@/components/visualizations/LaneTimeline';
import { languageName } from '@/lib/language-name';
import type { TimelineEvent } from '@/lib/visualization/types';

interface LanguageTimelineViewProps {
  timelineData: TimelineEvent[];
  onEventClick?: (id: string) => void;
}

/** More than this many in a family are told apart by branch. */
const MANY = 30;
const byBranch = (group: SpanGroup) => split(group, 1);
function split({ name, spans }: SpanGroup, depth: number): SpanGroup[] {
  if (spans.length <= MANY || depth > 8) return [{ name, spans }];
  const branches = Map.groupBy(spans as (Span & { path?: string[] })[], ({ path }) => path?.[depth] ?? path?.at(-1) ?? name);
  // One that holds nearly all of them tells nothing, so its own branches are used
  if (Math.max(...Array.from(branches.values(), ({ length }) => length)) > spans.length * 0.8) return split({ name, spans }, depth + 1);
  const [large, small] = [[...branches].filter(([, { length }]) => length > 3), [...branches].filter(([, { length }]) => length <= 3).flatMap(([, spans]) => spans)];
  return [
    ...large.sort((a, b) => b[1].length - a[1].length).map(([branch, spans]) => ({ name: branch === name ? name : `${name}: ${branch}`, spans })),
    ...(small.length > 0 ? [{ name: large.length > 0 ? `${name}: smaller branches` : name, spans: small }] : []),
  ];
}

/** When each dated language was spoken, by family, the family with the most first. */
export function LanguageTimelineView({ timelineData, onEventClick }: LanguageTimelineViewProps) {
  const groups = useMemo(
    () => groupSpans(timelineData.map(({ id, name, groupName, path, startYear, endYear, familyName, region, spoken }) => ({
      id, name: languageName(name), group: familyLabel(groupName), path, start: startYear, end: endYear, lasts: spoken,
      lines: [familyName === groupName ? undefined : familyName && familyLabel(familyName), region?.split(';').join(', ')],
    }))).flatMap(byBranch),
    [timelineData],
  );
  if (groups.length === 0) return <p className="p-10 text-center text-muted-foreground">No language that fits your choices has a date on record.</p>;
  return (
    <div className="h-full overflow-y-auto bg-background" tabIndex={0} role="region" aria-label="Timeline of languages">
      <p className="max-w-[65ch] px-4 py-5 text-muted-foreground">
        Each bar runs from the start on record for a language to its end, or to today if people still speak it. One that fades out has no end on record. Many starts are round numbers, and are estimates.
      </p>
      <div className="px-4 pb-10"><LaneTimeline groups={groups} onChoose={onEventClick} /></div>
    </div>
  );
}
