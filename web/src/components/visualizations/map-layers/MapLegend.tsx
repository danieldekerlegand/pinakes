import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import { MapPopover } from './MapPopover';
import type { LayerConfig } from '../../../lib/visualization/geospatial-types';
import { ROUTE_TYPE_COLORS } from '../../../lib/visualization/color-theme';
import { MapIconLegend } from './MapIcons';

function LineKey({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <svg width="20" height="12" className="flex-shrink-0" aria-hidden="true">
        <line x1="0" y1="6" x2="20" y2="6" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '5 3' : undefined} />
      </svg>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

interface MapLegendProps {
  layerConfigs: Map<string, LayerConfig>;
  activeLayers: Set<string>;
  familyColors?: Map<string, string>;
  /** Active custom icon types to display in the legend */
  activeIconTypes?: string[];
  /** Color overrides for custom icon types */
  iconColorOverrides?: Record<string, string>;
}

export function MapLegend({ layerConfigs, activeLayers, familyColors, activeIconTypes, iconColorOverrides }: MapLegendProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  // Get only visible layers
  const visibleLayers = useMemo(() => {
    return Array.from(layerConfigs.values()).filter((layer) => activeLayers.has(layer.id));
  }, [layerConfigs, activeLayers]);

  if (visibleLayers.length === 0) {
    return null;
  }

  return (
    <MapPopover open={isOpen} onOpenChange={setIsOpen} stays title="Legend" button={<><Info className="h-4 w-4 mr-2" />Legend</>}>
          <div className="space-y-3 p-1">
            {visibleLayers.map((layer) => (
              <div key={layer.id} className="space-y-1">
                <div className="text-xs font-medium text-foreground">{layer.name}</div>

                {/* Language Ranges */}
                {(layer.type === 'language-ranges' || layer.type === 'language-range-polygons') && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-3 rounded border-2 border-white" style={{ backgroundColor: '#60a5fa', opacity: 0.5 }} />
                      <span className="text-xs text-muted-foreground">Language Territory</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-6">Color by family</div>
                  </div>
                )}

                {/* Archaeological Sites */}
                {layer.type === 'archaeological-sites' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-amber-500" />
                      <span className="text-xs text-muted-foreground">Settlement</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-purple-500" />
                      <span className="text-xs text-muted-foreground">Temple/Ceremonial</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-red-500" />
                      <span className="text-xs text-muted-foreground">Burial Site</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Size by importance</div>
                  </div>
                )}

                {/* Civilizations */}
                {layer.type === 'civilizations' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-3 rounded border-2 border-purple-600" style={{ backgroundColor: '#c084fc', opacity: 0.3 }} />
                      <span className="text-xs text-muted-foreground">Civilization Boundary</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-6">Hatched pattern</div>
                  </div>
                )}

                {/* Historical Routes */}
                {layer.type === 'routes' && (
                  <div className="space-y-1">
                    {Object.entries(ROUTE_TYPE_COLORS).map(([type, color]) => (
                      <LineKey
                        key={type}
                        color={color}
                        label={type === 'unknown' ? 'Other' : type[0].toUpperCase() + type.slice(1)}
                      />
                    ))}
                    <LineKey color="#6b7280" label="Over land" />
                    <LineKey color="#6b7280" label="Over sea" dashed />
                  </div>
                )}

                {/* Battles */}
                {layer.type === 'battles' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-red-600" />
                      <span className="text-xs text-muted-foreground">Battle Site</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full border-2 border-yellow-400 bg-yellow-200" style={{ opacity: 0.7 }} />
                      <span className="text-xs text-muted-foreground">Active (flash)</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Visible within 50yr window</div>
                  </div>
                )}

                {/* Material Culture Heatmap */}
                {layer.type === 'material-culture-heatmap' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-3 rounded" style={{
                        background: 'linear-gradient(to right, blue, lime, red)'
                      }} />
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Low</span>
                      <span>High</span>
                    </div>
                    <div className="text-xs text-muted-foreground">Artifact density</div>
                  </div>
                )}

                {/* Material Culture */}
                {layer.type === 'material-culture' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-3 rounded border border-red-400" style={{ backgroundColor: '#fca5a5', opacity: 0.4 }} />
                      <span className="text-xs text-muted-foreground">Culture Region</span>
                    </div>
                  </div>
                )}

                {/* Cuisines */}
                {layer.type === 'cuisines' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-red-500" />
                      <span className="text-xs text-muted-foreground">East Asian</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-orange-500" />
                      <span className="text-xs text-muted-foreground">South Asian</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-green-500" />
                      <span className="text-xs text-muted-foreground">European</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Color by region</div>
                  </div>
                )}

                {/* Music */}
                {layer.type === 'music' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-fuchsia-500" />
                      <span className="text-xs text-muted-foreground">Music Tradition</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Color by tradition type</div>
                  </div>
                )}

                {/* Religions */}
                {layer.type === 'religions' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-primary" />
                      <span className="text-xs text-muted-foreground">Religion Origin</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Color by religion</div>
                  </div>
                )}

                {/* Haplogroups */}
                {layer.type === 'haplogroups' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-emerald-500" />
                      <span className="text-xs text-muted-foreground">Haplogroup Region</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Color by haplogroup type</div>
                  </div>
                )}

                {/* Language Contacts */}
                {layer.type === 'language-contacts' && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <svg width="16" height="12" className="flex-shrink-0">
                        <line x1="0" y1="6" x2="16" y2="6" stroke="#ef4444" strokeWidth="2" />
                      </svg>
                      <span className="text-xs text-muted-foreground">Superstrate</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg width="16" height="12" className="flex-shrink-0">
                        <line x1="0" y1="6" x2="16" y2="6" stroke="#3b82f6" strokeWidth="2" />
                      </svg>
                      <span className="text-xs text-muted-foreground">Adstrate</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg width="16" height="12" className="flex-shrink-0">
                        <line x1="0" y1="6" x2="16" y2="6" stroke="#8b5cf6" strokeWidth="2" strokeDasharray="4,2" />
                      </svg>
                      <span className="text-xs text-muted-foreground">Substrate</span>
                    </div>
                    <div className="text-xs text-muted-foreground ml-5">Thickness = intensity</div>
                  </div>
                )}
              </div>
            ))}

            {/* Custom Icon Types */}
            {activeIconTypes && activeIconTypes.length > 0 && (
              <div className="pt-2 border-t">
                <MapIconLegend activeTypes={activeIconTypes} colorOverrides={iconColorOverrides} />
              </div>
            )}

            {/* General Info */}
            <div className="pt-2 border-t text-xs text-muted-foreground">
              <div>Click features to select</div>
              <div>Hover for details</div>
            </div>
          </div>
    </MapPopover>
  );
}
