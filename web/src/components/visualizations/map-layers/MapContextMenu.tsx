import React, { useState, useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMapEvents } from 'react-leaflet';
import { Search, MapPin, Loader2, X, Globe, Landmark, Swords, Church, Music, UtensilsCrossed, Palette, Package, Pickaxe } from 'lucide-react';
import { formatYear } from '@/lib/data-explorer/format-year';
import { latLng } from '@/lib/lat-lng';

interface SpatialSearchResult {
  entityType: string;
  id: string;
  displayName: string;
  description: string;
  distanceKm: number | null;
  coordinates: { lat: number; lng: number } | null;
  timePeriod: string | null;
}

interface SpatialSearchResponse {
  results: SpatialSearchResult[];
  query: { raw: string };
  totalCount: number;
}

const ENTITY_ICONS: Record<string, React.ReactNode> = {
  language: <Globe className="h-3.5 w-3.5 text-primary" />,
  civilization: <Landmark className="h-3.5 w-3.5 text-muted-foreground" />,
  battle: <Swords className="h-3.5 w-3.5 text-red-500" />,
  religion: <Church className="h-3.5 w-3.5 text-amber-500" />,
  "music-tradition": <Music className="h-3.5 w-3.5 text-pink-500" />,
  cuisine: <UtensilsCrossed className="h-3.5 w-3.5 text-yellow-600" />,
  "art-tradition": <Palette className="h-3.5 w-3.5 text-fuchsia-500" />,
  "trade-good": <Package className="h-3.5 w-3.5 text-emerald-500" />,
  "archaeological-site": <Pickaxe className="h-3.5 w-3.5 text-muted-foreground" />,
};

interface MapContextMenuProps {
  /** The year shown at a point, given how far across the map it is (0 to 1). */
  yearAt: (across: number) => number;
  onFeatureSelect?: (id: string) => void;
}

export function MapContextMenu({ yearAt, onFeatureSelect }: MapContextMenuProps) {
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [clickLatLng, setClickLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [year, setYear] = useState(0);
  const [results, setResults] = useState<SpatialSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useMapEvents({
    contextmenu(e) {
      e.originalEvent.preventDefault();
      const containerPoint = e.containerPoint;
      setMenuPosition({ x: containerPoint.x, y: containerPoint.y });
      setClickLatLng({ lat: e.latlng.lat, lng: e.latlng.lng });
      setYear(yearAt(containerPoint.x / e.target.getSize().x));
      setShowResults(false);
      setResults([]);
    },
    click() {
      setMenuPosition(null);
      if (!showResults) {
        setClickLatLng(null);
      }
    },
  });

  // The map would otherwise take a click in the menu as one on itself, and close it first.
  const shield = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);
  }, []);

  // Close menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        resultsRef.current && !resultsRef.current.contains(e.target as Node)
      ) {
        setMenuPosition(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleWhatWasHere = useCallback(async () => {
    if (!clickLatLng) return;
    setMenuPosition(null);
    setLoading(true);
    setFailed(false);
    setShowResults(true);

    try {
      const params = new URLSearchParams({
        lat: clickLatLng.lat.toFixed(4),
        lng: clickLatLng.lng.toFixed(4),
        radius: '300',
      });
      params.set('year', String(year));
      const res = await fetch(`/api/search/spatial?${params}`);
      if (!res.ok) throw new Error(`${res.status}`);
      const data: SpatialSearchResponse = await res.json();
      setResults(data.results);
    } catch {
      setResults([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [clickLatLng, year]);

  const handleCloseResults = useCallback(() => {
    setShowResults(false);
    setResults([]);
    setClickLatLng(null);
  }, []);

  const handleResultClick = useCallback((result: SpatialSearchResult) => {
    if (onFeatureSelect) {
      onFeatureSelect(result.id);
    }
  }, [onFeatureSelect]);

  return (
    <>
      {/* Right-click context menu */}
      {menuPosition && (
        <div
          ref={(el) => { menuRef.current = el; shield(el); }}
          className="absolute z-[2000] bg-card rounded-lg shadow-lg border border-border py-1 min-w-[200px]"
          style={{ left: menuPosition.x, top: menuPosition.y }}
        >
          <button
            className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent text-left"
            onClick={handleWhatWasHere}
          >
            <Search className="h-4 w-4 text-primary" />
            <span>What was here?</span>
          </button>
          {clickLatLng && (
            <div className="px-3 py-1.5 text-xs text-muted-foreground border-t border-border flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {latLng(clickLatLng)}
            </div>
          )}
        </div>
      )}

      {/* Results panel */}
      {showResults && (
        <div
          ref={(el) => { resultsRef.current = el; shield(el); }}
          className="absolute bottom-24 right-4 z-[1500] bg-card rounded-lg shadow-lg border border-border w-80 max-h-96 overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">
                What was here?
              </span>
            </div>
            <button onClick={handleCloseResults} aria-label="Close" className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          {clickLatLng && (
            <div className="px-3 py-1.5 text-xs text-muted-foreground bg-surface-variant border-b border-border">
              {latLng(clickLatLng)}
              {year ? ` · ${formatYear(year)}` : ''}
            </div>
          )}

          <div className="overflow-y-auto flex-1">
            {loading && (
              <div className="flex items-center justify-center py-8" role="status">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="ml-2 text-sm text-muted-foreground">Searching...</span>
              </div>
            )}

            {!loading && results.length === 0 && (
              <div className="py-8 text-center text-sm text-muted-foreground">
                {failed ? <><p role="alert">What was here could not be loaded.</p><button type="button" onClick={() => void handleWhatWasHere()} className="mt-3 rounded-md border px-3 py-1.5 font-medium text-foreground hover:bg-accent">Try again</button></> : 'Nothing is recorded near here for this year.'}
              </div>
            )}

            {!loading && results.length > 0 && (
              <ul className="divide-y divide-border">
                {results.map((result) => (
                  <li key={`${result.entityType}-${result.id}`}>
                    <button
                      className="w-full text-left px-3 py-2 hover:bg-accent flex items-start gap-2"
                      onClick={() => handleResultClick(result)}
                    >
                      <span className="mt-0.5">
                        {ENTITY_ICONS[result.entityType] || <Search className="h-3.5 w-3.5 text-muted-foreground" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-foreground truncate">
                          {result.displayName}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {result.description}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {result.distanceKm !== null && (
                            <span className="text-xs text-muted-foreground">
                              {result.distanceKm < 1 ? '<1' : Math.round(result.distanceKm)} km
                            </span>
                          )}
                          {result.timePeriod && (
                            <span className="text-xs text-muted-foreground">
                              {result.timePeriod}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground capitalize whitespace-nowrap">
                        {result.entityType.replace('-', ' ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!loading && results.length > 0 && (
            <div className="px-3 py-1.5 text-xs text-muted-foreground border-t border-border text-center">
              {results.length} result{results.length !== 1 ? 's' : ''} found
            </div>
          )}
        </div>
      )}
    </>
  );
}
