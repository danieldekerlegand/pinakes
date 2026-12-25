import { useMemo } from "react";
import { GeoJsonLayer, SolidPolygonLayer } from "@deck.gl/layers";
import { flatLand } from "@/lib/geo/flat-land";
import { canvasColors, useTheme } from "./use-theme";
import { useWorldOutline } from "./use-world-outline";

/** A token as deck.gl takes a colour. */
export function rgb(color: string, alpha = 255): [number, number, number, number] {
  const hex = canvasColors()(color);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), alpha];
}

const WHOLE_WORLD = [[[-180, 90], [0, 90], [180, 90], [180, -90], [0, -90], [-180, -90]]];

/** The land under a deck.gl scene, and on a globe the sea. They ship with the app, so they need no network. */
export function useLandLayers(globe = false) {
  const theme = useTheme();
  const { data } = useWorldOutline();
  return useMemo(() => {
    const land = data && flatLand(data);
    // On a globe the land lies in the sea's own surface: it is painted over it, on the near side only
    const parameters = globe ? { cullMode: "back" as const, depthCompare: "always" as const, depthWriteEnabled: false } : { depthWriteEnabled: false };
    return [
      // A flat map has no edge to its sea: what holds it is given the colour
      globe && new SolidPolygonLayer({ id: `sea-${theme}`, data: WHOLE_WORLD, getPolygon: (ring) => ring, getFillColor: rgb("var(--map-water)") }),
      land && new GeoJsonLayer({
        id: `land-${theme}-${globe}`,
        parameters,
        data: land,
        getFillColor: rgb("var(--map-land)"),
        getLineColor: rgb("var(--map-coast)"),
        lineWidthUnits: "pixels",
        getLineWidth: 0.75,
      }),
    ];
  }, [data, theme, globe]);
}
