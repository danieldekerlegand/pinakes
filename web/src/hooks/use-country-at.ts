import { useQuery } from "@tanstack/react-query";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

/** What world-atlas shortens, and the names that take an article. */
const IN_FULL: Record<string, string> = {
  "Bosnia and Herz.": "Bosnia and Herzegovina", "Central African Rep.": "the Central African Republic", "Dem. Rep. Congo": "the Democratic Republic of the Congo",
  "Dominican Rep.": "the Dominican Republic", "Eq. Guinea": "Equatorial Guinea", "S. Sudan": "South Sudan", "W. Sahara": "Western Sahara", "Solomon Is.": "the Solomon Islands",
  "United States of America": "the United States", "United Kingdom": "the United Kingdom", Netherlands: "the Netherlands", Philippines: "the Philippines", "United Arab Emirates": "the United Arab Emirates",
};

/** The country that a place is in today, or null at sea. */
export function useCountryAt(place: [lat: number, lng: number] | null): string | null {
  const { data } = useQuery({
    queryKey: ["world-countries"],
    queryFn: async () => {
      const world = (await import("world-atlas/countries-110m.json")).default as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
      return feature(world, world.objects.countries).features;
    },
    enabled: place !== null,
    staleTime: Infinity,
    networkMode: "always",
  });
  const name = place && data?.find((country) => geoContains(country, [place[1], place[0]]))?.properties.name;
  return name ? IN_FULL[name] ?? name : null;
}
