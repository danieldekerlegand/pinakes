// ============================================================================
// Time-Based Filtering
// ============================================================================

/** Whether a record's own years take in this one: what is not recorded does not rule it out. */
export const aliveIn = (record: { timeOrigin?: number | null; timeEnd?: number | null }, year: number) =>
  (record.timeOrigin ?? -Infinity) <= year && year <= (record.timeEnd ?? Infinity);

/**
 * Filter GeoJSON features by time period
 */
export function filterGeoJSONByTime<T extends { properties: { timePeriod: { start: number | null; end: number | null } } }>(
  features: T[],
  currentYear: number
): T[] {
  return features.filter((feature) => {
    const { start, end } = feature.properties.timePeriod;

    if (start !== null && start > currentYear) return false;
    if (end === null) return true;
    if (end < currentYear) return false;

    return true;
  });
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Format time period for display. A period with no recorded start says so.
 */
export function formatTimePeriod(start: number | null, end: number | null): string {
  const formatYear = (year: number) => {
    if (year < 0) {
      return `${Math.abs(year)} BCE`;
    }
    return `${year} CE`;
  };

  if (start === null) return end === null ? 'Not dated' : `Until ${formatYear(end)}`;

  const startStr = formatYear(start);
  const endStr = end === null ? 'Present' : formatYear(end);

  if (start === end) return startStr;
  return `${startStr} - ${endStr}`;
}

