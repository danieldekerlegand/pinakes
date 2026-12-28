import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { formatYear } from '@/lib/data-explorer/format-year';

interface RelationshipEntity {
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

/** `cultural-influence` as "Cultural influence". */
const plainly = (type: string) => { const words = type.replace(/[-_]/g, ' '); return words.charAt(0).toUpperCase() + words.slice(1); };
const year = (text: string) => (text.trim() === '' ? null : Number(text));

/** Suggest that one culture or language came out of another, or was shaped by it. It waits for review and changes nothing by itself. */
export default function RelationshipBuilderPanel({ entities }: { entities: RelationshipEntity[] }) {
  const [source, setSource] = useState<RelationshipEntity | null>(null);
  const [target, setTarget] = useState<RelationshipEntity | null>(null);
  const [type, setType] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [confidence, setConfidence] = useState('60');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Confirmation | null>(null);
  const [sending, setSending] = useState(false);

  const kinds = useQuery<OptionsResponse>({ queryKey: ['/api/relationships/edge/options'], staleTime: 60_000 });
  const { data: likely } = useQuery<SuggestionsResponse | null>({
    queryKey: ['/api/relationships/suggestions', source?.id],
    enabled: !!source,
    staleTime: 60_000,
    queryFn: async () => {
      const response = await fetch(`/api/relationships/suggestions?${new URLSearchParams({ entityId: source!.id, limit: '4', minConfidence: '15' })}`);
      // Not every culture here is one that suggestions are made for
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });

  const same = !!source && source.id === target?.id;
  const named = (id: string) => entities.find((entity) => entity.id === id) ?? null;
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setSent(null); setError(null); };

  const use = ({ targetId, targetName, edge }: SuggestedRelationship) => {
    change(setTarget)({ id: targetId, name: targetName });
    setType(edge.relationshipType);
    setStart(edge.timeStart?.toString() ?? '');
    setEnd(edge.timeEnd?.toString() ?? '');
    setConfidence(String(edge.confidence));
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!source || !target || same || !type) {
      setError(same ? 'Nothing descends from itself: choose another.' : 'Choose both of them, and how they are linked.');
      return;
    }
    setSending(true);
    setError(null);
    setSent(null);
    const response = await fetch('/api/relationships/edge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId: source.id, sourceName: source.name, targetId: target.id, targetName: target.name, relationshipType: type,
        timeStart: year(start), timeEnd: year(end), confidence: confidence.trim() === '' ? undefined : Number(confidence), description: description.trim() || undefined,
      }),
    }).catch(() => null);
    const answer = await response?.json().catch(() => null);
    setSending(false);
    if (!response?.ok || !answer) {
      setError(answer?.errors?.length ? answer.errors.join('. ') : answer?.message ?? 'It could not be sent. What you wrote is still here: try again.');
      return;
    }
    setSent(answer.relationship);
    setSource(null); setTarget(null); setType(''); setStart(''); setEnd(''); setDescription('');
  };

  return (
    <form onSubmit={send} className="max-w-4xl space-y-4 p-4" aria-labelledby="link-title" data-testid="suggest-link">
      <div>
        <h2 id="link-title" className="text-xl">Suggest a link</h2>
        <p className="text-sm text-muted-foreground">It is read by a person before anything changes.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="text-sm"><p className="mb-1" aria-hidden="true">From</p><LanguagePicker label="From" what="culture or language" fallback="Choose one" languages={entities} value={source?.id ?? ''} onChange={(id) => change(setSource)(named(id))} /></div>
        <label className="text-sm">How they are linked
          <select value={type} onChange={(event) => change(setType)(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-input bg-background px-3 text-base" data-testid="relationship-type-select">
            <option value="">Choose one</option>
            {kinds.data?.relationshipTypes.map(({ name, description }) => <option key={name} value={name} title={description}>{plainly(name)}</option>)}
          </select>
        </label>
        <div className="text-sm"><p className="mb-1" aria-hidden="true">To</p><LanguagePicker label="To" what="culture or language" fallback={target?.name ?? 'Choose one'} languages={entities} value={target?.id ?? ''} onChange={(id) => change(setTarget)(named(id))} /></div>
      </div>
      {kinds.error && <p role="alert" className="text-sm">The kinds of link could not be loaded. <button type="button" className="font-medium text-primary underline" onClick={() => void kinds.refetch()}>Try again</button></p>}
      {source && !!likely?.suggestions.length && (
        <div data-testid="relationship-suggestions">
          <p className="text-sm">Likely for {source.name}</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {likely.suggestions.map((one) => (
              <li key={`${one.targetId} ${one.relationshipType}`}>
                <button type="button" onClick={() => use(one)} className="h-full w-full rounded-md border bg-card px-3 py-2 text-left hover:border-primary">
                  <span className="font-medium">{one.targetName}</span> <span className="text-sm text-muted-foreground">{plainly(one.relationshipType)}, {one.confidence} out of 100</span>
                  <span className="block text-sm text-muted-foreground">{one.rationale.map(({ detail }) => detail).join('. ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr_2fr]">
        <label className="text-sm">From the year<Input type="number" value={start} onChange={(event) => change(setStart)(event.target.value)} placeholder="-500 for 500 BCE" className="mt-1" /></label>
        <label className="text-sm">To the year<Input type="number" value={end} onChange={(event) => change(setEnd)(event.target.value)} placeholder="200" className="mt-1" /></label>
        <label className="text-sm">How sure, out of 100<Input type="number" min={1} max={100} value={confidence} onChange={(event) => change(setConfidence)(event.target.value)} className="mt-1" /></label>
        <label className="text-sm">What the evidence is<Input value={description} onChange={(event) => change(setDescription)(event.target.value)} placeholder="A book, a find, a page" className="mt-1" /></label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={sending} data-testid="relationship-submit">{sending ? 'Sending' : 'Send it for review'}</Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p role="status" className="text-sm">{sent && <>Sent for review: {sent.sourceName} to {sent.targetName}, {plainly(sent.relationshipType).toLowerCase()}{sent.timeStart !== null && `, from ${formatYear(sent.timeStart)}`}{sent.timeEnd !== null && ` until ${formatYear(sent.timeEnd)}`}.</>}</p>
      </div>
    </form>
  );
}
