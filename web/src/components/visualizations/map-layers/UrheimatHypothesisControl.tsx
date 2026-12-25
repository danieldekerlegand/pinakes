import React, { useState } from 'react';
import { Sparkles, X, ChevronDown } from 'lucide-react';
import { MapPopover } from './MapPopover';
import type { UrheimatHypothesisFeature } from './UrheimatHypothesisLayer';
import {
  competingFamilies,
  consensusLabel,
  consensusBadgeColor,
  familyLabel,
} from '../../../lib/visualization/urheimat-hypotheses';

interface UrheimatHypothesisControlProps {
  hypotheses: UrheimatHypothesisFeature[];
  activeHypothesisId: string | null;
  onSelectHypothesis: (id: string) => void;
  onClear: () => void;
}

/**
 * Toggle control for competing Urheimat (homeland) hypotheses (US-002). Groups
 * hypotheses by language family and, for each family with ≥2 competing hypotheses,
 * lets the user switch between them. The active hypothesis drives which migration
 * routes the map highlights vs dims (see EnhancedLanguageMapView route wiring).
 *
 * Each hypothesis is clearly labelled as a scholarly hypothesis with its consensus
 * level, key proponents, and source count.
 */
export function UrheimatHypothesisControl({
  hypotheses,
  activeHypothesisId,
  onSelectHypothesis,
  onClear,
}: UrheimatHypothesisControlProps) {
  const [open, setOpen] = useState(false);
  const families = competingFamilies(hypotheses);

  if (families.length === 0) return null;

  const active = activeHypothesisId
    ? hypotheses.find((h) => h.id === activeHypothesisId) ?? null
    : null;

  return (
      <MapPopover
        open={open}
        onOpenChange={setOpen}
        title="Competing homeland hypotheses"
        buttonClassName={`${active ? 'border-primary text-primary' : ''}`}
        button={<>
        <Sparkles className="mr-1.5 h-4 w-4" />
        Urheimat
        <ChevronDown className="ml-1 h-3.5 w-3.5" />
        </>}
        actions={<>{active && (
              <button onClick={onClear} className="text-xs text-primary hover:underline">
                Clear
              </button>
            )}</>}
      >

          <div className="space-y-3">
            {families.map((group) => (
              <div key={group.familyId}>
                <div className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {familyLabel(group.familyId)}
                </div>
                <div className="space-y-1">
                  {group.hypotheses.map((h) => {
                    const isActive = h.id === activeHypothesisId;
                    return (
                      <button
                        key={h.id}
                        onClick={() => onSelectHypothesis(h.id)}
                        className={`w-full rounded-md border p-2 text-left transition ${
                          isActive
                            ? 'border-primary bg-primary/10'
                            : 'border-transparent hover:bg-accent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-medium text-foreground">{h.hypothesisName}</span>
                          {isActive && (
                            <span className="mt-0.5 flex-shrink-0 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                              ON
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{h.proposedRegion}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[10px] ${consensusBadgeColor(h.scholarlyConsensusLevel)}`}
                          >
                            {h.scholarlyConsensusLevel}% · {consensusLabel(h.scholarlyConsensusLevel)}
                          </span>
                          {h.sources.length > 0 && (
                            <span className="text-[10px] text-muted-foreground">
                              {h.sources.length} source{h.sources.length === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        {h.keyProponents.length > 0 && (
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            {h.keyProponents.slice(0, 3).join(', ')}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-2 border-t px-1 pt-1.5 text-[10px] text-muted-foreground">
            Scholarly hypotheses. Selecting one highlights the migration routes it implies and dims the
            rest — it never changes the underlying data.
          </p>
      </MapPopover>
  );
}
