/** Where on the map the gaps along known routes lie, for `pages/hypotheses.tsx`. */
export interface SitePrediction {
  id: string;
  center: { lat: number; lng: number };
  uncertaintyRadiusKm: number;
  confidence: number;
  nearestKnownKm: number;
  basedOn: { corridorId: string; corridorName: string };
  rationale: string;
}

/**
 * The predictions with longitudes moved onto one side of the 180° line, so a cluster in
 * the Pacific is drawn together and not at both edges of the map.
 */
export function joinAcrossDateLine(predictions: SitePrediction[]): SitePrediction[] {
  const lngs = predictions.map((p) => p.center.lng).sort((a, b) => a - b);
  let gap = 360 + (lngs[0] ?? 0) - (lngs[lngs.length - 1] ?? 0);
  let splitAt = -Infinity;
  for (let i = 1; i < lngs.length; i++) {
    if (lngs[i] - lngs[i - 1] > gap) {
      gap = lngs[i] - lngs[i - 1];
      splitAt = lngs[i];
    }
  }
  return predictions.map((p) =>
    p.center.lng < splitAt ? { ...p, center: { ...p.center, lng: p.center.lng + 360 } } : p,
  );
}

/** [south-west, north-east] corners around every prediction. */
export function overlayBounds(
  predictions: SitePrediction[],
): [[number, number], [number, number]] {
  if (predictions.length === 0) return [[-50, -120], [70, 160]];
  const lats = predictions.map((p) => p.center.lat);
  const lngs = predictions.map((p) => p.center.lng);
  return [
    [Math.min(...lats) - 5, Math.min(...lngs) - 5],
    [Math.max(...lats) + 5, Math.max(...lngs) + 5],
  ];
}
