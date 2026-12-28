import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Link2, Sparkles, X } from 'lucide-react';

/**
 * Relationship builder (US-003) — drag one entity onto another to author a
 * typed edge (source, target, relationship_type, time range, confidence). The
 * authored edge is POSTed to `/api/relationships/edge`, which lands it in the
 * contribution review queue (never a direct TSV write). Self edges and
 * duplicates are rejected server-side (409/400) and surfaced inline; a
 * successful edge is echoed back as a confirmation card.
 *
 * The relationship-type vocabulary is the canonical edge vocabulary fetched from
 * `/api/relationships/edge/options`.
 */

export interface RelationshipEntity {
  id: string;
  name: string;
}

interface RelationshipTypeOption {
  name: string;
  token: string;
  description: string;
}

interface OptionsResponse {
  relationshipTypes: RelationshipTypeOption[];
  existingEdges: { sourceId: string; targetId: string; relationshipType: string }[];
}

interface Confirmation {
  sourceName: string;
  targetName: string;
  relationshipType: string;
  relationshipToken: string;
  timeStart: number | null;
  timeEnd: number | null;
  confidence: number;
}

interface SuggestionRationale {
  kind: 'linguistic' | 'temporal' | 'spatial';
  score: number;
  detail: string;
}

interface SuggestedRelationship {
  targetId: string;
  targetName: string;
  targetType: string;
  relationshipType: string;
  relationshipToken: string;
  confidence: number;
  rationale: SuggestionRationale[];
  edge: {
    relationshipType: string;
    timeStart: number | null;
    timeEnd: number | null;
    confidence: number;
  };
}

interface SuggestionsResponse {
  source: { id: string; name: string; entityType: string };
  count: number;
  suggestions: SuggestedRelationship[];
}

interface Props {
  entities: RelationshipEntity[];
  onSubmitted?: () => void;
}

const RATIONALE_ICON: Record<SuggestionRationale['kind'], string> = {
  linguistic: '🗣',
  temporal: '⏳',
  spatial: '📍',
};

function labelFor(type: string): string {
  return type
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const DROP_MIME = 'application/x-relationship-entity';

export default function RelationshipBuilderPanel({ entities, onSubmitted }: Props) {
  const [source, setSource] = useState<RelationshipEntity | null>(null);
  const [target, setTarget] = useState<RelationshipEntity | null>(null);
  const [relationshipType, setRelationshipType] = useState('');
  const [timeStart, setTimeStart] = useState('');
  const [timeEnd, setTimeEnd] = useState('');
  const [confidence, setConfidence] = useState('60');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: options } = useQuery<OptionsResponse>({
    queryKey: ['/api/relationships/edge/options'],
    staleTime: 60 * 1000,
  });

  const relationshipTypes = options?.relationshipTypes ?? [];

  // Authoring-time suggestions (US-010): once a source entity is chosen, surface
  // the most likely relationships (ranked by temporal/spatial/linguistic
  // proximity). These NEVER auto-create an edge — "Use" only pre-fills the
  // composer; the contributor still confirms via "Create relationship".
  const { data: suggestionData, isFetching: loadingSuggestions } = useQuery<SuggestionsResponse>({
    queryKey: ['/api/relationships/suggestions', { entityId: source?.id, limit: 6, minConfidence: 15 }],
    enabled: !!source,
    staleTime: 60 * 1000,
    // The source may not exist in the cross-domain corpus (404) — treat that as
    // "no suggestions" rather than an error.
    queryFn: async () => {
      const params = new URLSearchParams({
        entityId: source!.id,
        limit: '6',
        minConfidence: '15',
      });
      const res = await fetch(`/api/relationships/suggestions?${params.toString()}`);
      if (!res.ok && res.status !== 404) throw new Error(String(res.status));
      if (res.status === 404) return { source: { id: source!.id, name: source!.name, entityType: '' }, count: 0, suggestions: [] };
      return res.json();
    },
  });

  const suggestions = suggestionData?.suggestions ?? [];

  const applySuggestion = (s: SuggestedRelationship) => {
    setTarget({ id: s.targetId, name: s.targetName });
    setRelationshipType(s.edge.relationshipType);
    setTimeStart(s.edge.timeStart != null ? String(s.edge.timeStart) : '');
    setTimeEnd(s.edge.timeEnd != null ? String(s.edge.timeEnd) : '');
    setConfidence(String(s.edge.confidence));
    setConfirmation(null);
    setError(null);
  };

  const filteredEntities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? entities.filter((e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q))
      : entities;
    return list.slice(0, 60);
  }, [entities, search]);

  const handleDragStart = (e: React.DragEvent, entity: RelationshipEntity) => {
    e.dataTransfer.setData(DROP_MIME, JSON.stringify(entity));
    e.dataTransfer.effectAllowed = 'link';
  };

  const handleDrop = (e: React.DragEvent, slot: 'source' | 'target') => {
    e.preventDefault();
    const raw = e.dataTransfer.getData(DROP_MIME);
    if (!raw) return;
    try {
      const entity = JSON.parse(raw) as RelationshipEntity;
      if (slot === 'source') setSource(entity);
      else setTarget(entity);
      setConfirmation(null);
      setError(null);
    } catch {
      /* ignore malformed drops */
    }
  };

  const isSelfEdge = !!source && !!target && source.id === target.id;

  const canSubmit =
    !!source && !!target && !isSelfEdge && !!relationshipType && !submitting;

  const reset = () => {
    setSource(null);
    setTarget(null);
    setRelationshipType('');
    setTimeStart('');
    setTimeEnd('');
    setDescription('');
  };

  const handleSubmit = async () => {
    if (!source || !target) return;
    setSubmitting(true);
    setError(null);
    setConfirmation(null);
    try {
      const body = {
        sourceId: source.id,
        sourceName: source.name,
        targetId: target.id,
        targetName: target.name,
        relationshipType,
        timeStart: timeStart.trim() === '' ? null : Number(timeStart),
        timeEnd: timeEnd.trim() === '' ? null : Number(timeEnd),
        confidence: confidence.trim() === '' ? undefined : Number(confidence),
        description: description.trim() || undefined,
      };
      const res = await fetch('/api/relationships/edge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          Array.isArray(data.errors) && data.errors.length > 0
            ? data.errors.join('; ')
            : data.message || 'Failed to create relationship',
        );
        return;
      }
      setConfirmation(data.relationship as Confirmation);
      reset();
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create relationship');
    } finally {
      setSubmitting(false);
    }
  };

  const DropSlot = ({
    slot,
    entity,
    label,
  }: {
    slot: 'source' | 'target';
    entity: RelationshipEntity | null;
    label: string;
  }) => (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => handleDrop(e, slot)}
      className={`flex-1 min-h-[52px] rounded-md border-2 border-dashed px-3 py-2 text-sm transition-colors ${
        entity ? 'border-blue-400 bg-blue-50' : 'border-border bg-surface-variant'
      }`}
      data-testid={`relationship-drop-${slot}`}
    >
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      {entity ? (
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-foreground truncate">{entity.name}</span>
          <button
            onClick={() => (slot === 'source' ? setSource(null) : setTarget(null))}
            className="text-muted-foreground hover:text-foreground"
            aria-label={`Clear ${label}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <span className="text-muted-foreground">Drag one here</span>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3 p-4 text-sm">
      <div className="flex items-center gap-2 text-foreground">
        <Link2 className="h-4 w-4" />
        <span className="font-semibold">Propose a link</span>
        <span className="text-xs text-muted-foreground">Drag one culture onto another</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Entity palette */}
        <div className="border rounded-md p-2 bg-card">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find one"
            className="w-full mb-2 h-8 px-2 border rounded text-sm"
          />
          <div className="max-h-48 overflow-y-auto flex flex-wrap gap-1.5">
            {filteredEntities.map((entity) => (
              <div
                key={entity.id}
                draggable
                onDragStart={(e) => handleDragStart(e, entity)}
                className="cursor-grab active:cursor-grabbing select-none rounded border border-border bg-surface-variant px-2 py-1 text-xs hover:bg-accent"
                title={entity.id}
                data-testid="relationship-entity-chip"
              >
                {entity.name}
              </div>
            ))}
            {filteredEntities.length === 0 && (
              <span className="text-xs text-muted-foreground">Nothing matches.</span>
            )}
          </div>
        </div>

        {/* Edge composer */}
        <div className="border rounded-md p-3 bg-card flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <DropSlot slot="source" entity={source} label="From" />
            <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
            <DropSlot slot="target" entity={target} label="To" />
          </div>

          {isSelfEdge && (
            <p className="text-xs text-red-600">
              Nothing descends from itself: choose another.
            </p>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">How they are linked</span>
            <select
              value={relationshipType}
              onChange={(e) => setRelationshipType(e.target.value)}
              className="h-8 px-2 border rounded text-sm"
              data-testid="relationship-type-select"
            >
              <option value="">Choose one</option>
              {relationshipTypes.map((t) => (
                <option key={t.name} value={t.name} title={t.description}>
                  {labelFor(t.name)}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Start year</span>
              <input
                type="number"
                value={timeStart}
                onChange={(e) => setTimeStart(e.target.value)}
                placeholder="e.g. -500"
                className="h-8 px-2 border rounded text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">End year</span>
              <input
                type="number"
                value={timeEnd}
                onChange={(e) => setTimeEnd(e.target.value)}
                placeholder="e.g. 200"
                className="h-8 px-2 border rounded text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">How sure, out of 100</span>
              <input
                type="number"
                min={1}
                max={100}
                value={confidence}
                onChange={(e) => setConfidence(e.target.value)}
                className="h-8 px-2 border rounded text-sm"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Why you think so (optional)</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What the evidence is"
              className="h-8 px-2 border rounded text-sm"
            />
          </label>

          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="h-9 rounded bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            data-testid="relationship-submit"
          >
            {submitting ? 'Sending…' : 'Send it for review'}
          </button>

          {error && (
            <p className="text-xs text-red-600" role="alert">
              {error}
            </p>
          )}

          {confirmation && (
            <div
              className="rounded border border-green-300 bg-green-50 p-2 text-xs text-green-800"
              role="status"
            >
              <div className="flex items-center gap-1 font-medium">
                <Check className="h-3.5 w-3.5" /> Sent for review
              </div>
              <div className="mt-1">
                <span className="font-medium">{confirmation.sourceName}</span>{' '}
                <span className="text-green-600">
                  —{labelFor(confirmation.relationshipType)}→
                </span>{' '}
                <span className="font-medium">{confirmation.targetName}</span>
                {confirmation.timeStart !== null && (
                  <span className="text-green-600">
                    {' '}
                    ({confirmation.timeStart}
                    {confirmation.timeEnd !== null ? `–${confirmation.timeEnd}` : ''})
                  </span>
                )}
                <span className="text-green-600"> · {confirmation.confidence}% sure</span>
              </div>
            </div>
          )}

          {source && (suggestions.length > 0 || loadingSuggestions) && (
            <div className="mt-1 border-t pt-2" data-testid="relationship-suggestions">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Suggested for {source.name}
                {loadingSuggestions && <span className="text-muted-foreground">· finding…</span>}
              </div>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {suggestions.map((s) => (
                  <div
                    key={`${s.targetId}-${s.relationshipType}`}
                    className="rounded border border-border bg-surface-variant p-2 text-xs"
                    data-testid="relationship-suggestion"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-medium text-foreground">{s.targetName}</span>{' '}
                        <span className="text-muted-foreground">— {labelFor(s.relationshipType)}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-muted-foreground">{s.confidence}%</span>
                        <button
                          onClick={() => applySuggestion(s)}
                          className="rounded bg-primary px-2 py-0.5 text-primary-foreground hover:bg-primary/90"
                          data-testid="relationship-suggestion-use"
                        >
                          Use
                        </button>
                      </div>
                    </div>
                    {s.rationale.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {s.rationale.map((r) => (
                          <span
                            key={r.kind}
                            className="rounded bg-card border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                            title={r.detail}
                          >
                            {RATIONALE_ICON[r.kind]} {r.detail}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
