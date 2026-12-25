import React from 'react';
import { Columns2, X, ArrowLeftRight, Eye, Timer, Layers, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '../../ui/button';
import type { ComparisonMode, ComparisonLayerType } from '../hooks/useSplitScreen';
import { formatYear, ALL_COMPARISON_LAYERS, COMPARISON_LAYER_LABELS } from '../hooks/useSplitScreen';

interface SplitScreenComparisonProps {
  isOpen: boolean;
  mode: ComparisonMode;
  leftYear: number;
  rightYear: number;
  minYear: number;
  maxYear: number;
  dividerPosition: number;
  blinkInterval: number;
  blinkShowingLeft: boolean;
  showOptions: boolean;
  onShowOptions: (show: boolean) => void;
  onClose: () => void;
  onModeChange: (mode: ComparisonMode) => void;
  onLeftYearChange: (year: number) => void;
  onRightYearChange: (year: number) => void;
  onDividerPositionChange: (position: number) => void;
  onBlinkIntervalChange: (interval: number) => void;
  onSwapYears: () => void;
  leftLayers: Set<ComparisonLayerType>;
  rightLayers: Set<ComparisonLayerType>;
  onToggleLeftLayer: (layer: ComparisonLayerType) => void;
  onToggleRightLayer: (layer: ComparisonLayerType) => void;
}

export function SplitScreenComparison({
  isOpen,
  mode,
  leftYear,
  rightYear,
  minYear,
  maxYear,
  dividerPosition,
  blinkInterval,
  blinkShowingLeft,
  showOptions,
  onShowOptions,
  onClose,
  onModeChange,
  onLeftYearChange,
  onRightYearChange,
  onDividerPositionChange,
  onBlinkIntervalChange,
  onSwapYears,
  leftLayers,
  rightLayers,
  onToggleLeftLayer,
  onToggleRightLayer,
}: SplitScreenComparisonProps) {
  if (!isOpen) return null;

  return (
    <div className={`absolute top-16 right-4 z-[1000] bg-card rounded-lg shadow-lg border p-3 w-72 max-w-[calc(100vw-2rem)] ${showOptions ? "map-panel max-h-[calc(var(--map-panel-height)-3rem)] max-sm:max-h-[var(--map-panel-height)] overflow-y-auto" : "map-comparison"}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Columns2 className="h-4 w-4 text-primary" />
          <span className="font-medium text-sm">Map Comparison</span>
        </div>
        <div className="flex items-center">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onShowOptions(!showOptions)}
          aria-expanded={showOptions}
          aria-label="Comparison options"
          className="h-6 w-6 p-0"
        >
          {showOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close comparison" className="h-6 w-6 p-0">
          <X className="h-3 w-3" />
        </Button>
        </div>
      </div>

      {showOptions && (
      <>
      {/* Mode Selector */}
      <div className="mt-3 flex gap-1 mb-3 bg-muted rounded-md p-0.5">
        <button
          onClick={() => onModeChange('swipe')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors ${
            mode === 'swipe'
              ? 'bg-card text-primary shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Columns2 className="h-3 w-3" />
          Swipe
        </button>
        <button
          onClick={() => onModeChange('blink')}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors ${
            mode === 'blink'
              ? 'bg-card text-primary shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Eye className="h-3 w-3" />
          Blink
        </button>
      </div>

      {/* Year Comparison */}
      <div className="space-y-2 mb-3">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <label className="text-xs text-muted-foreground block mb-0.5">Left / Period A</label>
            <div className="flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded-full bg-primary flex-shrink-0" />
              <span className="text-xs font-medium">{formatYear(leftYear)}</span>
            </div>
          </div>
          <button
            onClick={onSwapYears}
            className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
            title="Swap years"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>
          <div className="flex-1 text-right">
            <label className="text-xs text-muted-foreground block mb-0.5">Right / Period B</label>
            <div className="flex items-center justify-end gap-1">
              <span className="text-xs font-medium text-orange-600">{formatYear(rightYear)}</span>
              <span className="inline-block w-2 h-2 rounded-full bg-orange-500 flex-shrink-0" />
            </div>
          </div>
        </div>

        {/* Left Year Slider */}
        <div>
          <input
            type="range"
            min={minYear}
            max={maxYear}
            value={leftYear}
            aria-label="Left year"
            onChange={(e) => onLeftYearChange(parseInt(e.target.value))}
            className="w-full h-1.5 bg-primary/10 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
        </div>

        {/* Right Year Slider */}
        <div>
          <input
            type="range"
            min={minYear}
            max={maxYear}
            value={rightYear}
            aria-label="Right year"
            onChange={(e) => onRightYearChange(parseInt(e.target.value))}
            className="w-full h-1.5 bg-orange-100 rounded-lg appearance-none cursor-pointer accent-orange-500"
          />
        </div>

        <div className="flex justify-between text-[10px] text-muted-foreground">
          <span>{formatYear(minYear)}</span>
          <span>{formatYear(maxYear)}</span>
        </div>
      </div>

      {/* Swipe-specific: Divider Position */}
      {mode === 'swipe' && (
        <div className="mb-3">
          <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
            <Columns2 className="h-3 w-3" />
            Divider position: {Math.round(dividerPosition)}%
          </label>
          <input
            type="range"
            min={10}
            max={90}
            value={dividerPosition}
            aria-label="Divider position"
            onChange={(e) => onDividerPositionChange(parseInt(e.target.value))}
            className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-gray-600"
          />
        </div>
      )}

      {/* Blink-specific: Interval */}
      {mode === 'blink' && (
        <div className="mb-3">
          <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
            <Timer className="h-3 w-3" />
            Blink speed: {(blinkInterval / 1000).toFixed(1)}s
          </label>
          <input
            type="range"
            min={200}
            max={5000}
            step={100}
            value={blinkInterval}
            aria-label="Blink speed"
            onChange={(e) => onBlinkIntervalChange(parseInt(e.target.value))}
            className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-gray-600"
          />
          <div className="flex justify-between text-[10px] text-muted-foreground mt-0.5">
            <span>Fast (0.2s)</span>
            <span>Slow (5s)</span>
          </div>

          {/* Blink indicator */}
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Showing:</span>
            <span
              className={`font-medium transition-colors ${
                blinkShowingLeft ? 'text-blue-600' : 'text-orange-600'
              }`}
            >
              {blinkShowingLeft ? formatYear(leftYear) : formatYear(rightYear)}
            </span>
            <span
              className={`inline-block w-2 h-2 rounded-full transition-colors ${
                blinkShowingLeft ? 'bg-blue-500' : 'bg-orange-500'
              }`}
            />
          </div>
        </div>
      )}

      {/* Per-side layer configuration */}
      <div className="mb-3">
        <label className="text-xs text-muted-foreground mb-1.5 block flex items-center gap-1">
          <Layers className="h-3 w-3" />
          Layers per side
        </label>
        <div className="grid grid-cols-2 gap-2">
          {/* Left side layers */}
          <div>
            <span className="text-[10px] text-primary font-medium block mb-1">Left / A</span>
            {ALL_COMPARISON_LAYERS.map((layer) => (
              <label key={`left-${layer}`} className="flex items-center gap-1.5 text-[11px] text-foreground cursor-pointer mb-0.5">
                <input
                  type="checkbox"
                  checked={leftLayers.has(layer)}
                  onChange={() => onToggleLeftLayer(layer)}
                  className="w-3 h-3 rounded accent-blue-600"
                />
                {COMPARISON_LAYER_LABELS[layer]}
              </label>
            ))}
          </div>
          {/* Right side layers */}
          <div>
            <span className="text-[10px] text-orange-600 font-medium block mb-1">Right / B</span>
            {ALL_COMPARISON_LAYERS.map((layer) => (
              <label key={`right-${layer}`} className="flex items-center gap-1.5 text-[11px] text-foreground cursor-pointer mb-0.5">
                <input
                  type="checkbox"
                  checked={rightLayers.has(layer)}
                  onChange={() => onToggleRightLayer(layer)}
                  className="w-3 h-3 rounded accent-orange-500"
                />
                {COMPARISON_LAYER_LABELS[layer]}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Tips */}
      <div className="text-[10px] text-muted-foreground border-t pt-2">
        {mode === 'swipe'
          ? 'Drag the divider. Other layers show on the left only.'
          : 'Map alternates between two time periods'}
      </div>
      </>
      )}
    </div>
  );
}

// ============================================================================
// Toggle Button (to be placed in map controls)
// ============================================================================

interface SplitScreenToggleProps {
  isActive: boolean;
  onToggle: () => void;
}

export function SplitScreenToggle({ isActive, onToggle }: SplitScreenToggleProps) {
  return (
    <Button
      variant={isActive ? 'default' : 'outline'}
      size="sm"
      onClick={onToggle}
      title="Compare two time periods"
      aria-label="Toggle split-screen time comparison"
      className="min-w-[40px] min-h-[40px] touch-manipulation"
    >
      <Columns2 className="h-4 w-4" />
    </Button>
  );
}
