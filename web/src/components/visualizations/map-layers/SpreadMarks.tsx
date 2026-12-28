import L from 'leaflet';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

/** Pixels from the middle of one mark to that of the next, when they stand in a ring */
const APART = 21;

/** The marks that stand on one spot, by that spot. A cluster parts its own. */
function stacks(map: L.Map, homes: WeakMap<L.CircleMarker, L.LatLng>, putBack: () => void): L.CircleMarker[][] {
  const at = new Map<string, L.CircleMarker[]>();
  map.eachLayer((mark) => {
    // Dots smaller than these are painted by the thousand, as texture
    if (!(mark instanceof L.CircleMarker) || mark instanceof L.Circle || mark.getRadius() < 6 || '__parent' in mark) return;
    if (!homes.has(mark)) mark.on('move', () => mark.getLatLng().equals(homes.get(mark)!) && putBack());
    const home = homes.get(mark) ?? mark.getLatLng();
    homes.set(mark, home);
    const spot = `${home.lat.toFixed(3)} ${home.lng.toFixed(3)}`;
    at.set(spot, [...(at.get(spot) ?? []), mark]);
  });
  return [...at.values()].filter((marks) => marks.length > 1);
}

/** Sets marks that would cover one another in a ring around their place, so that each can be seen and chosen. */
export function SpreadMarks() {
  const map = useMap();
  useEffect(() => {
    const homes = new WeakMap<L.CircleMarker, L.LatLng>();
    let timer: number | undefined;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(spread, 60);
    };
    const spread = () => {
      // React sets every mark back in its place whenever the map is drawn again
      for (const marks of stacks(map, homes, later)) {
        const middle = map.project(homes.get(marks[0])!);
        const radius = Math.max(APART / 2, (APART * marks.length) / (2 * Math.PI));
        marks.forEach((mark, i) => {
          const turn = (2 * Math.PI * i) / marks.length - Math.PI / 2;
          mark.setLatLng(map.unproject(middle.add([radius * Math.cos(turn), radius * Math.sin(turn)])));
        });
      }
    };
    map.on('layeradd zoomend', later);
    later();
    return () => {
      window.clearTimeout(timer);
      map.off('layeradd zoomend', later);
    };
  }, [map]);
  return null;
}
