import { forceCollide, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3';
import L from 'leaflet';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

/** How much of a mark at least stays clear of the others, as a share of its radius */
const CLEAR = 0.9;

interface Placed extends SimulationNodeDatum { mark: L.CircleMarker; home: L.Point; room: number }

/** Every mark that moves when it would be covered. Dots smaller than these are painted by the thousand, as texture; a cluster parts its own. */
function marksOf(map: L.Map): L.CircleMarker[] {
  const marks: L.CircleMarker[] = [];
  map.eachLayer((mark) => {
    if (mark instanceof L.CircleMarker && !(mark instanceof L.Circle) && mark.options.interactive && mark.getRadius() >= 5 && !('__parent' in mark)) marks.push(mark);
  });
  return marks;
}

/** Moves marks apart that would cover one another at this zoom, as little as it takes, so that each can be seen and chosen. */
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
      const placed = marksOf(map).map((mark): Placed => {
        // React sets every mark back in its place whenever the map is drawn again
        if (!homes.has(mark)) {
          homes.set(mark, mark.getLatLng());
          mark.on('move', () => mark.getLatLng().equals(homes.get(mark)!) && later());
        }
        const home = map.project(homes.get(mark)!);
        return { mark, home, x: home.x, y: home.y, room: mark.getRadius() * CLEAR };
      });
      forceSimulation(placed)
        .force('home', forceX<Placed>(({ home }) => home.x).strength(0.08))
        .force('level', forceY<Placed>(({ home }) => home.y).strength(0.08))
        .force('apart', forceCollide<Placed>(({ room }) => room).strength(1).iterations(4))
        .stop()
        .tick(80);
      for (const { mark, home, x, y } of placed) {
        const moved = Math.hypot(x! - home.x, y! - home.y) > 0.5;
        const at = moved ? map.unproject([x!, y!]) : homes.get(mark)!;
        if (!mark.getLatLng().equals(at)) mark.setLatLng(at);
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

/** Browsers stop the Tab key at every mark that listens for the focus, as Leaflet's tooltips do. The marks are walked with the arrow keys instead. */
export function MarksOutOfTabOrder() {
  const map = useMap();
  useEffect(() => {
    const skip = (mark: L.Layer) => mark instanceof L.Path && mark.getElement()?.setAttribute('tabindex', '-1');
    const added = ({ layer }: L.LayerEvent) => void skip(layer);
    map.eachLayer(skip);
    map.on('layeradd', added);
    return () => void map.off('layeradd', added);
  }, [map]);
  return null;
}
