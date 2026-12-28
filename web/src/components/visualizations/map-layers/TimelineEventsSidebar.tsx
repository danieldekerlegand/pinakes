import React, { useMemo } from 'react';
import { ChevronDown, Clock, Swords, MapPin, Route } from 'lucide-react';
import type { CivilizationFeature, HistoricalRouteFeature, ArchaeologicalSiteFeature } from '../../../lib/visualization/geospatial-types';
import type { BattleFeature } from './BattlesLayer';

interface TimelineEventsSidebarProps {
  currentYear: number;
  civilizations: CivilizationFeature[];
  routes: HistoricalRouteFeature[];
  archaeologicalSites: ArchaeologicalSiteFeature[];
  battles: BattleFeature[];
  isVisible: boolean;
}

interface TimelineEvent {
  type: 'civilization' | 'battle' | 'site' | 'route';
  name: string;
  detail: string;
  year: number;
}

export function TimelineEventsSidebar({
  currentYear,
  civilizations,
  routes,
  archaeologicalSites,
  battles,
  isVisible,
}: TimelineEventsSidebarProps) {
  const formatYear = (year: number) => {
    if (year < 0) return `${Math.abs(year)} BCE`;
    return `${year} CE`;
  };

  const events = useMemo(() => {
    const items: TimelineEvent[] = [];
    const windowSize = 100; // Show events within 100 years

    // Civilizations active at current time
    for (const civ of civilizations) {
      const { start, end } = civ.properties.timePeriod;
      if (start <= currentYear && (end === null || end >= currentYear)) {
        // Highlight if it just started or is about to end
        if (Math.abs(start - currentYear) < windowSize) {
          items.push({
            type: 'civilization',
            name: civ.properties.name,
            detail: `Founded ${formatYear(start)}`,
            year: start,
          });
        } else if (end !== null && Math.abs(end - currentYear) < windowSize) {
          items.push({
            type: 'civilization',
            name: civ.properties.name,
            detail: `Falls ${formatYear(end)}`,
            year: end,
          });
        }
      }
    }

    // Battles near current year
    for (const battle of battles) {
      const year = parseInt(battle.date);
      if (!isNaN(year) && Math.abs(year - currentYear) <= windowSize) {
        items.push({
          type: 'battle',
          name: battle.name,
          detail: `${formatYear(year)}${battle.warName ? ` - ${battle.warName}` : ''}`,
          year,
        });
      }
    }

    // Archaeological sites being founded
    for (const site of archaeologicalSites) {
      const { start } = site.properties.timePeriod;
      if (start !== null && Math.abs(start - currentYear) <= windowSize) {
        items.push({
          type: 'site',
          name: site.properties.name,
          detail: `Founded ${formatYear(start)}`,
          year: start,
        });
      }
    }

    // Routes active at current time
    for (const route of routes) {
      const { start, end } = route.properties.timePeriod;
      if (Math.abs(start - currentYear) <= windowSize) {
        items.push({
          type: 'route',
          name: route.properties.name,
          detail: `Begins ${formatYear(start)}`,
          year: start,
        });
      }
    }

    // Sort by proximity to current year
    items.sort((a, b) => Math.abs(a.year - currentYear) - Math.abs(b.year - currentYear));

    return items.slice(0, 8); // Max 8 events
  }, [currentYear, civilizations, battles, archaeologicalSites, routes]);

  if (!isVisible || events.length === 0) return null;

  const icons = { battle: Swords, civilization: Clock, site: MapPin, route: Route };

  return (
    <details className="map-events group hidden w-60 overflow-hidden rounded-lg border bg-card shadow-lg md:block">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 hover:bg-accent">
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Around {formatYear(currentYear)}</span><span className="block text-xs text-muted-foreground">{events.length === 1 ? 'One beginning or end' : `${events.length} beginnings and ends`}</span></span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="max-h-[min(340px,calc(var(--map-panel-height)-7rem))] divide-y overflow-y-auto border-t">
        {events.map(({ type, name, detail }) => {
          const Icon = icons[type];
          return (
            <li key={`${type} ${name}`} className="flex items-start gap-2 px-3 py-2">
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{name}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
