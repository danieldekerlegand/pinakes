/** Roughly where a named region is, for records that give a region and no point. */
const REGION_COORDS: Record<string, { lat: number; lng: number }> = {
  'Africa': { lat: 5, lng: 20 },
  'East Africa': { lat: 0, lng: 35 },
  'West Africa': { lat: 10, lng: -5 },
  'North Africa': { lat: 30, lng: 10 },
  'South Africa': { lat: -25, lng: 28 },
  'Central Africa': { lat: 0, lng: 20 },
  'Europe': { lat: 48, lng: 10 },
  'Western Europe': { lat: 46, lng: 2 },
  'Eastern Europe': { lat: 50, lng: 30 },
  'Northern Europe': { lat: 60, lng: 15 },
  'Southern Europe': { lat: 40, lng: 15 },
  'Central Europe': { lat: 48, lng: 15 },
  'Middle East': { lat: 32, lng: 44 },
  'Near East': { lat: 35, lng: 38 },
  'Central Asia': { lat: 42, lng: 65 },
  'South Asia': { lat: 22, lng: 78 },
  'East Asia': { lat: 35, lng: 105 },
  'Southeast Asia': { lat: 10, lng: 110 },
  'Northeast Asia': { lat: 55, lng: 130 },
  'Siberia': { lat: 60, lng: 100 },
  'Oceania': { lat: -10, lng: 150 },
  'Americas': { lat: 10, lng: -80 },
  'North America': { lat: 45, lng: -100 },
  'South America': { lat: -15, lng: -60 },
  'Arctic': { lat: 70, lng: -40 },
};

/** The most specific region the text names, or null: an unnamed one is not placed. */
export function regionCoords(text: string): { lat: number; lng: number } | null {
  const wanted = text.toLowerCase();
  const [match] = Object.keys(REGION_COORDS)
    .filter((region) => wanted.includes(region.toLowerCase()))
    .sort((a, b) => b.length - a.length);
  return match ? REGION_COORDS[match] : null;
}
