import { useMemo } from 'react';
import { LaneTimeline, groupSpans } from '@/components/visualizations/LaneTimeline';
import type { TimelineEvent } from '@/lib/visualization/types';

interface LanguageTimelineViewProps {
  timelineData: TimelineEvent[];
  onEventClick?: (id: string) => void;
}

/** When each dated language was spoken, by family, the family with the most first. */
export function LanguageTimelineView({ timelineData, onEventClick }: LanguageTimelineViewProps) {
  const groups = useMemo(
    () => groupSpans(timelineData.map(({ id, name, groupName, startYear, endYear, familyName, region, spoken }) => ({
      id, name, group: groupName, start: startYear, end: endYear, lasts: spoken,
      lines: [familyName === groupName ? undefined : familyName, region?.split(';').join(', ')],
    }))),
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
