import { useCallback, useEffect, useRef, useState } from 'react';
import type { NarrationPoint } from '../../../lib/visualization/geospatial-types';
import { useVisualization } from '../../../contexts/VisualizationContext';

/** Every map layer is drawn again for a new year, so the year moves ten times a second and no more. */
const TICK = 100;
/** How long a caption stays once its year has been passed. */
const CAPTION = 6000;

/** The year the maps show, shared by both of them, and playing through it. */
export function useTimeSlider(captions: NarrationPoint[] = []) {
  const { state: { temporal }, updateTemporal, setCurrentYear: moveTo } = useVisualization();
  const { currentYear, minYear, maxYear, isPlaying, playbackSpeed, stepSize } = temporal;
  const [activeNarration, setActiveNarration] = useState<NarrationPoint | null>(null);

  const now = useRef(currentYear);
  now.current = currentYear;
  const written = useRef(captions);
  written.current = captions;

  useEffect(() => {
    if (!isPlaying) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const time = performance.now();
      const from = now.current;
      const to = Math.min(maxYear, Math.round(from + (playbackSpeed * Math.min(time - last, 500)) / 1000));
      last = time;
      now.current = to;
      const passed = written.current.filter((point) => point.year > from && point.year <= to).pop();
      if (passed) setActiveNarration(passed);
      updateTemporal({ currentYear: to, isPlaying: to < maxYear });
    }, TICK);
    return () => window.clearInterval(timer);
  }, [isPlaying, playbackSpeed, maxYear, updateTemporal]);

  // Leaving the map stops the clock
  useEffect(() => () => updateTemporal({ isPlaying: false }), [updateTemporal]);

  useEffect(() => {
    if (!activeNarration) return;
    const timer = window.setTimeout(() => setActiveNarration(null), CAPTION);
    return () => window.clearTimeout(timer);
  }, [activeNarration]);

  const setCurrentYear = useCallback(
    (year: number) => moveTo(Math.max(minYear, Math.min(maxYear, Math.round(year)))),
    [moveTo, minYear, maxYear],
  );

  /** From the last year, playing starts again at `first`, the earliest year with something to show. */
  const toggle = useCallback((first = minYear) => {
    updateTemporal(isPlaying ? { isPlaying: false } : { isPlaying: true, ...(now.current >= maxYear ? { currentYear: first } : {}) });
  }, [isPlaying, minYear, maxYear, updateTemporal]);

  return {
    state: temporal,
    currentYear,
    isPlaying,
    activeNarration,
    toggle,
    setCurrentYear,
    setPlaybackSpeed: useCallback((speed: number) => updateTemporal({ playbackSpeed: speed }), [updateTemporal]),
    setStepSize: useCallback((size: number) => updateTemporal({ stepSize: size }), [updateTemporal]),
    stepForward: useCallback(() => setCurrentYear(now.current + stepSize), [setCurrentYear, stepSize]),
    stepBackward: useCallback(() => setCurrentYear(now.current - stepSize), [setCurrentYear, stepSize]),
    dismissNarration: useCallback(() => setActiveNarration(null), []),
  };
}

/** Whether what has the focus does something of its own with a key. */
export const hasOwnKeys = (target: EventTarget | null) =>
  target instanceof Element && target.closest('button, a, input, textarea, select, [role=button], [role=dialog], [role=menu], [role=listbox]') !== null;

/** Space plays, the arrows step, Home and End jump, unless the key belongs to what has the focus. */
export function timeKey(time: ReturnType<typeof useTimeSlider>, event: KeyboardEvent): boolean {
  const { minYear, maxYear } = time.state;
  const acts: Record<string, () => void> = {
    ' ': () => time.toggle(),
    ArrowLeft: time.stepBackward,
    ArrowRight: time.stepForward,
    Home: () => time.setCurrentYear(minYear),
    End: () => time.setCurrentYear(maxYear),
  };
  if (hasOwnKeys(event.target) || !acts[event.key]) return false;
  event.preventDefault();
  acts[event.key]();
  return true;
}
