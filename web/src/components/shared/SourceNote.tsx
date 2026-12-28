import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LICENCE_TIERS, type Provenance } from '@/lib/record';

const TONE: Record<string, string> = {
  core: 'border-success/40 text-success',
  'share-alike': 'border-primary/40 text-primary',
  'non-commercial': 'border-warning/50 text-warning',
};

/** The licence a claim is under, by what a reader may do with it. */
export function LicenceTier({ provenance }: { provenance: Provenance }) {
  const { licenseTier, license } = provenance;
  const tier = LICENCE_TIERS[licenseTier] ?? LICENCE_TIERS.unknown;
  const stamped = license && license !== 'unknown' ? license : null;
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium', TONE[licenseTier] ?? 'border-input text-muted-foreground')} title={tier.means}>
      {tier.name}{stamped && ` (${stamped})`}
    </span>
  );
}

/** Where one claim comes from, in one line: its sources, how sure it is, and its licence. */
export function SourceNote({ provenance, className }: { provenance: Provenance; className?: string }) {
  const { sources, sourceUrl, confidence } = provenance;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground', className)}>
      <span>{sources.length > 0 ? sources.join('; ') : 'No source recorded'}</span>
      {sourceUrl && <a className="inline-flex items-center gap-1 text-primary underline" href={sourceUrl} target="_blank" rel="noreferrer">Open<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>}
      {confidence !== null && <span>{Math.round(confidence * 100)}% sure</span>}
      <LicenceTier provenance={provenance} />
    </div>
  );
}

/** The same, given the room of a panel of its own. */
export function SourcePanel({ provenance, elsewhere = false }: { provenance: Provenance; /** Its parts name their own, above */ elsewhere?: boolean }) {
  const { sources, sourceUrl, retrievedAt, confidence, licenseTier } = provenance;
  return (
    <dl className="space-y-4 text-sm" data-testid="record-sources">
      {!elsewhere && <div>
        <dt className="text-muted-foreground">Sources</dt>
        <dd className="mt-1">
          {sources.length > 0 || sourceUrl
            ? <ul className="space-y-1">{sources.map((source) => <li key={source}>{source}</li>)}</ul>
            : 'Not given yet for the record as a whole'}
          {sourceUrl && (
            <a className="mt-1 inline-flex items-center gap-1 break-all text-primary underline" href={sourceUrl} target="_blank" rel="noreferrer">
              {new URL(sourceUrl).hostname.replace(/^www\./, '')}
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          )}
          {retrievedAt && <p className="text-muted-foreground">Read on {new Date(`${retrievedAt}T12:00`).toLocaleDateString("en-US", { dateStyle: "long" })}</p>}
        </dd>
      </div>}
      {confidence !== null && (
        <div>
          <dt className="text-muted-foreground">Confidence</dt>
          <dd className="mt-1 flex items-center gap-3">
            <span className="h-1.5 flex-1 rounded-full bg-muted" aria-hidden="true">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${confidence * 100}%` }} />
            </span>
            {Math.round(confidence * 100)}%
          </dd>
        </div>
      )}
      <div>
        <dt className="text-muted-foreground">License</dt>
        <dd className="mt-1 space-y-1">
          <LicenceTier provenance={provenance} />
          <p className="text-muted-foreground">{(LICENCE_TIERS[licenseTier] ?? LICENCE_TIERS.unknown).means}.</p>
        </dd>
      </div>
    </dl>
  );
}
