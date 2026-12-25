import React, { useMemo } from 'react';
import Slider from 'rc-slider';
import { Layers, ChevronDown, ChevronUp, Eye, EyeOff, Bookmark, Tag } from 'lucide-react';
import { Button } from '../../ui/button';
import { Checkbox } from '../../ui/checkbox';
import { Card } from '../../ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../ui/collapsible';
import { Badge } from '../../ui/badge';
import type { LayerConfig, BlendMode } from '../../../lib/visualization/geospatial-types';
import { LAYER_PRESETS } from '../../../lib/visualization/geospatial-types';
import { SLIDER_COLORS } from '../../../lib/visualization/color-theme';
import 'rc-slider/assets/index.css';

const LABEL_LAYERS = [
  { id: 'region-labels', name: 'Region Labels' },
  { id: 'civilization-labels', name: 'Civilization Labels' },
  { id: 'culture-labels', name: 'Culture Labels' },
  { id: 'settlement-labels', name: 'Settlement Labels' },
  { id: 'route-labels', name: 'Route Labels' },
] as const;

const BLEND_MODE_OPTIONS: { value: BlendMode; label: string; description: string }[] = [
  { value: 'normal', label: 'Normal', description: 'Standard alpha compositing' },
  { value: 'multiply', label: 'Multiply', description: 'Darker overlaps' },
  { value: 'screen', label: 'Screen', description: 'Brighter overlaps' },
  { value: 'overlay', label: 'Overlay', description: 'High contrast' },
];

interface LayerPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layerConfigs: Map<string, LayerConfig>;
  activeLayers: Set<string>;
  onToggleLayer: (layerId: string) => void;
  onOpacityChange: (layerId: string, opacity: number) => void;
  onShowAll: () => void;
  onHideAll: () => void;
  onShowCategory: (category: string) => void;
  onHideCategory: (category: string) => void;
  onApplyPreset?: (presetId: string) => void;
  activePresetId?: string | null;
  enabledLabelLayers?: Set<string>;
  onToggleLabelLayer?: (layerId: string) => void;
  blendMode?: BlendMode;
  onBlendModeChange?: (mode: BlendMode) => void;
}

export function LayerPanel({
  open,
  onOpenChange,
  layerConfigs,
  activeLayers,
  onToggleLayer,
  onOpacityChange,
  onShowAll,
  onHideAll,
  onShowCategory,
  onHideCategory,
  onApplyPreset,
  activePresetId,
  enabledLabelLayers,
  onToggleLabelLayer,
  blendMode = 'multiply',
  onBlendModeChange,
}: LayerPanelProps) {
  const [openCategories, setOpenCategories] = React.useState<Set<string>>(
    new Set(['languages']) // Language layers open by default
  );
  const [showPresets, setShowPresets] = React.useState(false);

  // Group layers by category
  const layersByCategory = useMemo(() => {
    const grouped = new Map<string, LayerConfig[]>();

    Array.from(layerConfigs.values()).forEach((config) => {
      const category = config.category;
      if (!grouped.has(category)) {
        grouped.set(category, []);
      }
      grouped.get(category)!.push(config);
    });

    return grouped;
  }, [layerConfigs]);

  const toggleCategory = (category: string) => {
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const getCategoryIcon = (category: string) => {
    const colors: Record<string, string> = {
      languages: 'bg-blue-500',
      archaeology: 'bg-amber-500',
      civilizations: 'bg-purple-500',
      routes: 'bg-green-500',
      culture: 'bg-red-500',
      cuisines: 'bg-orange-500',
      music: 'bg-fuchsia-500',
      religions: 'bg-indigo-500',
      genetics: 'bg-emerald-500',
    };
    return colors[category] || 'bg-muted-foreground';
  };

  const formatCategoryName = (category: string): string => {
    return category.charAt(0).toUpperCase() + category.slice(1);
  };

  const getCategoryVisibleCount = (category: string): number => {
    const categoryLayers = layersByCategory.get(category) || [];
    return categoryLayers.filter((layer) => activeLayers.has(layer.id)).length;
  };

  if (!open) {
    return (
      <div className="absolute top-4 right-4 z-[1000]">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenChange(true)}
          className="bg-card shadow-lg"
        >
          <Layers className="h-4 w-4 mr-2" />
          Layers
        </Button>
      </div>
    );
  }

  return (
    <div className="map-panel absolute top-4 right-4 z-[1000] w-72">
      <Card className="max-h-[var(--map-panel-height,calc(100dvh-16.5rem))] overflow-y-auto bg-card shadow-lg">
        <div className="p-3">
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5" />
              <h3 className="font-semibold">Map Layers</h3>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
          </div>

          {/* Presets */}
          {onApplyPreset && (
            <div className="mb-3">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-between text-xs h-7"
                onClick={() => setShowPresets(!showPresets)}
              >
                <div className="flex items-center gap-1">
                  <Bookmark className="h-3 w-3" />
                  <span>Presets</span>
                  {activePresetId && (
                    <Badge variant="secondary" className="text-xs h-4 px-1">
                      {LAYER_PRESETS.find((p) => p.id === activePresetId)?.name}
                    </Badge>
                  )}
                </div>
                {showPresets ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </Button>

              {showPresets && (
                <div className="mt-1 space-y-1">
                  {LAYER_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      variant={activePresetId === preset.id ? 'default' : 'outline'}
                      size="sm"
                      className="w-full justify-start text-xs h-7"
                      onClick={() => onApplyPreset(preset.id)}
                    >
                      {preset.name}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Blend Mode Selector */}
          {onBlendModeChange && (
            <div className="mb-3">
              <div className="text-xs font-medium text-foreground mb-1.5">Overlap Blend Mode</div>
              <div className="flex gap-1">
                {BLEND_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onBlendModeChange(opt.value)}
                    className={`flex-1 px-1.5 py-1 text-xs rounded border transition-colors ${
                      blendMode === opt.value
                        ? 'bg-primary/10 border-primary/30 text-primary font-medium'
                        : 'bg-card border-border text-muted-foreground hover:bg-accent'
                    }`}
                    title={opt.description}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Show All / Hide All */}
          <div className="flex gap-2 mb-4">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={onShowAll}
            >
              <Eye className="h-4 w-4 mr-1" />
              Show All
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={onHideAll}
            >
              <EyeOff className="h-4 w-4 mr-1" />
              Hide All
            </Button>
          </div>

          {/* Label Toggles */}
          {enabledLabelLayers && onToggleLabelLayer && (
            <Collapsible className="mb-3">
              <div className="border rounded-lg">
                <CollapsibleTrigger className="w-full p-2 hover:bg-accent flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium text-sm">Map Labels</span>
                    <Badge variant="outline" className="text-xs">
                      {enabledLabelLayers.size}/{LABEL_LAYERS.length}
                    </Badge>
                  </div>
                  <ChevronDown className="h-4 w-4" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="p-2 border-t bg-surface-variant space-y-1">
                    {LABEL_LAYERS.map((ll) => (
                      <div key={ll.id} className="flex items-center gap-2 bg-card rounded p-1.5">
                        <Checkbox
                          checked={enabledLabelLayers.has(ll.id)}
                          onCheckedChange={() => onToggleLabelLayer(ll.id)}
                          id={`label-${ll.id}`}
                        />
                        <label htmlFor={`label-${ll.id}`} className="text-xs cursor-pointer flex-1">
                          {ll.name}
                        </label>
                      </div>
                    ))}
                  </div>
                </CollapsibleContent>
              </div>
            </Collapsible>
          )}

          {/* Layer Categories */}
          <div className="space-y-2 max-h-[320px] overflow-y-auto">
            {Array.from(layersByCategory.entries()).map(([category, layers]) => {
              const isExpanded = openCategories.has(category);
              const visibleCount = getCategoryVisibleCount(category);

              return (
                <Collapsible
                  key={category}
                  open={isExpanded}
                  onOpenChange={() => toggleCategory(category)}
                >
                  <div className="border rounded-lg">
                    {/* Category Header */}
                    <CollapsibleTrigger className="w-full p-2 hover:bg-accent flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded ${getCategoryIcon(category)}`} />
                        <span className="font-medium text-sm">{formatCategoryName(category)}</span>
                        <Badge variant="outline" className="text-xs">
                          {visibleCount}/{layers.length}
                        </Badge>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </CollapsibleTrigger>

                    {/* Category Controls */}
                    <CollapsibleContent>
                      <div className="p-2 border-t bg-surface-variant">
                        <div className="flex gap-1 mb-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="flex-1 h-7 text-xs"
                            onClick={() => onShowCategory(category)}
                          >
                            Show All
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="flex-1 h-7 text-xs"
                            onClick={() => onHideCategory(category)}
                          >
                            Hide All
                          </Button>
                        </div>

                        {/* Individual Layers */}
                        <div className="space-y-2">
                          {layers.map((layer) => {
                            const isVisible = activeLayers.has(layer.id);

                            return (
                              <div key={layer.id} className="bg-card rounded p-2 space-y-2">
                                {/* Layer Name & Checkbox */}
                                <div className="flex items-center gap-2">
                                  <Checkbox
                                    checked={isVisible}
                                    onCheckedChange={() => onToggleLayer(layer.id)}
                                    id={`layer-${layer.id}`}
                                  />
                                  <label
                                    htmlFor={`layer-${layer.id}`}
                                    className="text-sm flex-1 cursor-pointer"
                                  >
                                    {layer.name}
                                  </label>
                                </div>

                                {/* Opacity Slider */}
                                {isVisible && (
                                  <div className="pl-6 pr-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs text-muted-foreground w-16">Opacity:</span>
                                      <Slider
                                        min={0}
                                        max={100}
                                        value={Math.round(layer.opacity * 100)}
                                        onChange={(value) => {
                                          if (typeof value === 'number') {
                                            onOpacityChange(layer.id, value / 100);
                                          }
                                        }}
                                        trackStyle={{ backgroundColor: SLIDER_COLORS.track, height: 4 }}
                                        railStyle={{ backgroundColor: SLIDER_COLORS.rail, height: 4 }}
                                        handleStyle={{
                                          borderColor: SLIDER_COLORS.track,
                                          height: 14,
                                          width: 14,
                                          marginTop: -5,
                                          backgroundColor: '#fff',
                                        }}
                                      />
                                      <span className="text-xs text-muted-foreground w-10 text-right">
                                        {Math.round(layer.opacity * 100)}%
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </CollapsibleContent>
                  </div>
                </Collapsible>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}
