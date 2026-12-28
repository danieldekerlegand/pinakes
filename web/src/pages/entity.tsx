import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Copy } from "lucide-react";
import CiteButton from "@/components/culture-profile/cite-button";
import { ContributorAttribution } from "@/components/ContributorAttribution";
import { EntityAnnotations } from "@/components/annotations/EntityAnnotations";
import { ShowInGraphButton } from "@/components/graph/ShowInGraphButton";
import { familyLabel } from "@/lib/visualization/family-outline";
import { RecordFacts } from "@/components/record/RecordFacts";
import { RelatedEntities } from "@/components/shared/RelatedEntities";
import { SourceNote, SourcePanel } from "@/components/shared/SourceNote";
import { AddToCollectionButton } from "@/components/collections/AddToCollectionButton";
import { openSearch } from "@/components/SiteSearch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatYear } from "@/lib/data-explorer/format-year";
import { languageName } from "@/lib/language-name";
import { describeRecord } from "@/lib/describe-record";
import { atlasPath, recordPath, yearsOf, type CorpusRecord, type LineageEnd } from "@/lib/record";

const LanguageExtras = lazy(() => import("@/components/record/LanguageExtras").then((part) => ({ default: part.LanguageExtras })));
const CultureExtras = lazy(() => import("@/components/record/CultureExtras").then((part) => ({ default: part.CultureExtras })));
const RecordMap = lazy(() => import("@/components/shared/RecordMap"));

/** The kinds a citation can be made for, by the name the citation service gives them. */
const CITED: Record<string, string> = {
  civilization: "civilizations", "culture-profile": "culture-profiles", "archaeological-site": "archaeological-sites", deity: "deities",
};
const LINKS_SHOWN = 12;
const FROM_YEAR = -4000;

class NotFound extends Error {}

const span = (start: number | null, end: number | null) => yearsOf({ start, end });

/** `/entity/:domain/:id`: the permanent page of one record, with the source of all it says. */
export default function EntityPage() {
  const [, params] = useRoute("/entity/:domain/:id");
  const { domain = "", id = "" } = params ?? {};
  const { data: record, error, refetch } = useQuery<CorpusRecord>({
    queryKey: ["/api/record", domain, id],
    retry: false,
    queryFn: async () => {
      const response = await fetch(`/api/record/${encodeURIComponent(domain)}/${encodeURIComponent(id)}`);
      if (response.status === 404) throw new NotFound();
      if (!response.ok) throw new Error(`The service answered ${response.status}`);
      return response.json();
    },
  });

  useEffect(() => {
    if (!record) return;
    const before = document.title;
    document.title = `${record.name} | Pinakes`;
    return () => void (document.title = before);
  }, [record]);
  // `/entity/language/latin` was asked for by name: the address becomes the record's own
  const [, navigate] = useLocation();
  useEffect(() => {
    if (record && record.id !== id) navigate(recordPath(record.domain, record.id), { replace: true });
  }, [record, id, navigate]);

  return (
      <div className="page">
        {record ? <Record key={`${domain}/${id}`} record={record} /> : error ? (
          <div className="max-w-xl space-y-4" data-testid="entity-not-found">
            <h1 className="text-3xl">{error instanceof NotFound ? "There is no such record" : "This record could not be loaded"}</h1>
            <p className="text-muted-foreground">
              {error instanceof NotFound
                ? <>Nothing here has the id <code className="break-all rounded bg-muted px-1">{id}</code>. It may have been renamed or merged into another record.</>
                : `${error.message}.`}
            </p>
            {error instanceof NotFound
              ? <Button variant="outline" onClick={openSearch}>Search the atlas</Button>
              : <Button variant="outline" onClick={() => void refetch()}>Try again</Button>}
          </div>
        ) : (
          <div className="space-y-4" data-testid="entity-loading" role="status" aria-label="Loading the record">
            <div className="h-10 w-72 max-w-full animate-pulse rounded bg-muted" />
            <div className="h-72 animate-pulse rounded-lg bg-muted" />
          </div>
        )}
      </div>
  );
}

function Record({ record }: { record: CorpusRecord }) {
  const { domain, id, years, areas, place, facts, links, lineage, provenance } = record;
  // The areas can begin before the record does: the Roman Empire's do with the Republic
  const [area, setArea] = useState(() => Math.max(0, areas.findIndex((each) => (each.start ?? -Infinity) >= (years.start ?? -Infinity))));
  const shown = areas[area];
  const gone = years.start !== null && years.end === null && facts.some(({ label, values }) => (label === "Status" && /extinct|dormant/i.test(values[0])) || (label === "Still in use" && values[0] === "no"));
  const signs = facts.find(({ label }) => label === "Sample characters")?.values.join(" ").split(/\s+/);
  const when = gone ? `From ${formatYear(years.start!)}, with no end recorded` : span(years.start, years.end);
  const atlas = atlasPath(record, shown?.start ?? years.start, shown?.end ?? years.end, shown?.geometry);
  const summary = record.summary ?? describeRecord(record);
  const parts = provenance.sources.length === 0 && !provenance.sourceUrl ? [...new Set([...areas, ...lineage].flatMap((part) => part.provenance.sources))] : [];
  const entity = { type: domain, id, name: record.name };
  const located = areas.length > 0 || place !== null;

  return (
    <article data-testid="entity-page">
      <p className="text-sm font-medium text-highlight" data-testid="entity-type-badge">{record.kind}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h1 className="text-4xl sm:text-5xl" data-testid="entity-name">{record.name}</h1>
        <div className="flex flex-wrap gap-2">
          {domain === "culture-profile" && <Button asChild variant="outline" size="sm"><Link href={`/culture-profile/${encodeURIComponent(id)}/report`}>Full report</Link></Button>}
          <AddToCollectionButton entity={entity} label="Collect" />
          <ShowInGraphButton entity={entity} variant="outline" />
          {CITED[domain] && <CiteButton domain={CITED[domain]} entityId={id} filename={record.name} label="Cite" />}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 text-lg text-muted-foreground">
        {record.nativeName && record.nativeName !== record.name && <span>{record.nativeName}</span>}
        {when && <span>{when}</span>}
      </p>
      {summary && <p className="mt-5 max-w-3xl font-serif text-xl leading-relaxed">{summary}</p>}
      {(years.start !== null || years.end !== null) && <Lifespan record={record} gone={gone} />}

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-10">
          {located && (
            <section aria-label="Where it was">
              <div className="h-72 overflow-hidden rounded-lg border sm:h-96">
                <Suspense fallback={<div className="h-full animate-pulse bg-muted" />}>
                  <RecordMap areas={areas} place={place} shown={shown} />
                </Suspense>
              </div>
              {areas.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Which period to draw">
                  {areas.map((each, i) => (
                    <Button key={i} size="sm" variant={i === area ? "default" : "outline"} aria-pressed={i === area} className="h-auto whitespace-normal py-1.5 text-left" onClick={() => setArea(i)}>
                      {each.label ?? span(each.start, each.end) ?? `Area ${i + 1}`}
                    </Button>
                  ))}
                </div>
              )}
              {shown && shown.geometry.type.endsWith("Polygon") && <p className="mt-3 text-sm text-muted-foreground">A rough outline, drawn on the land it covers: the edge was never this exact.</p>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {shown ? <SourceNote provenance={shown.provenance} /> : <span className="text-xs text-muted-foreground">One place is recorded, and no area.</span>}
                {atlas && <Link href={atlas} className="inline-flex items-center gap-1 text-sm text-primary hover:underline" data-testid="entity-view-atlas">See it on the atlas<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
              </div>
            </section>
          )}

          {signs && (
            <section aria-label="Some of its signs">
              <ul className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-lg border bg-card px-6 py-8 text-5xl leading-tight sm:gap-x-10 sm:text-6xl">
                {signs.map((sign) => <li key={sign}>{sign}</li>)}
              </ul>
            </section>
          )}

          {facts.length > 0 && (
            <section aria-labelledby="facts">
              <h2 id="facts" className="text-2xl">What is recorded</h2>
              <div className="mt-4"><RecordFacts facts={facts.filter(({ label }) => label !== "Sample characters")} /></div>
            </section>
          )}

          <Suspense fallback={null}>
            {domain === "language" && <LanguageExtras id={id} name={record.name} />}
            {domain === "culture-profile" && <CultureExtras id={id} />}
          </Suspense>

          {lineage.length > 0 && (
            <section aria-labelledby="lineage">
              <h2 id="lineage" className="text-2xl">Where it came from, and what came of it</h2>
              <ul className="mt-4 space-y-4">
                {lineage.map((step, i) => (
                  <li key={i} className="border-l-2 border-highlight pl-4">
                    <p>
                      <LineageName end={step.subject} /> <span className="text-muted-foreground">{step.verb}</span> <LineageName end={step.object} />
                      {(step.start !== null || step.end !== null) && <span className="text-muted-foreground">, {span(step.start, step.end)?.replace(/^\D/, (first) => first.toLowerCase())}</span>}
                    </p>
                    {step.description && <p className="mt-1 text-sm">{step.description}</p>}
                    <SourceNote provenance={step.provenance} className="mt-1" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {links.length > 0 && (
            <section aria-labelledby="links">
              <h2 id="links" className="text-2xl">Connected records</h2>
              <div className="mt-4 grid gap-x-10 gap-y-6 sm:grid-cols-2">
                {links.map((group) => <Links key={group.label} group={group} />)}
              </div>
            </section>
          )}

          {!located && facts.length === 0 && links.length === 0 && lineage.length === 0 && (
            <p className="text-muted-foreground">Only the name of this record is known so far.</p>
          )}
        </div>

        <div className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <section className="rounded-lg border bg-card p-5" aria-labelledby="sources">
            <h2 id="sources" className="mb-4 text-lg">Where this comes from</h2>
            {parts.length > 0 && (
              <div className="mb-4 text-sm">
                <p className="text-muted-foreground">Its {[areas.length > 0 && "areas", lineage.length > 0 && "descent"].filter(Boolean).join(" and ")}</p>
                <ul className="mt-1 space-y-1">{parts.map((source) => <li key={source}>{source}</li>)}</ul>
              </div>
            )}
            <SourcePanel provenance={provenance} elsewhere={parts.length > 0} />
          </section>
          <RelatedEntities entity={entity} title="Near it in the graph" />
          <ContributorAttribution entityType={domain} entityId={id} />
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground hover:text-foreground">Your own notes</summary>
            <EntityAnnotations entity={entity} className="mt-1" />
          </details>
          <Permalink stableId={record.stableId} />
          <p className="text-sm text-muted-foreground">Something wrong here? <Link href={`/contribute?record=${domain}:${encodeURIComponent(id)}`} className="text-primary underline underline-offset-2">Correct it</Link></p>
        </div>
      </div>
    </article>
  );
}

const LineageName = ({ end: { name, link, self } }: { end: LineageEnd }) =>
  link ? <Link className="font-medium text-primary hover:underline" href={recordPath(link.domain, link.id)}>{name}</Link> : <span className={self ? undefined : "font-medium"}>{name}</span>;

function Links({ group: { label, items, total } }: { group: CorpusRecord["links"][number] }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, LINKS_SHOWN);
  return (
    <div className="min-w-0">
      <h3 className="text-base">{label}{total > 1 && <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">{total.toLocaleString("en")}</span>}</h3>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        {shown.map((item) => (
          <li key={`${item.domain}/${item.id ?? item.name}`} className="max-w-full">
            {item.domain
              ? <Link href={recordPath(item.domain, item.id)} className="text-primary hover:underline">{item.domain === "language-family" ? familyLabel(item.name) : item.name}</Link>
              : <span className="text-muted-foreground" title="No record of its own">{languageName(item.name)}</span>}
          </li>
        ))}
      </ul>
      {items.length > LINKS_SHOWN && (
        <button type="button" className="mt-1 text-sm text-muted-foreground underline hover:text-foreground" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${items.length === total ? "all " : ""}${items.length.toLocaleString("en")}`}
        </button>
      )}
    </div>
  );
}

/** Its years against the last six thousand. */
function Lifespan({ record: { years, areas }, gone }: { record: CorpusRecord; gone: boolean }) {
  const last = new Date().getFullYear();
  const first = Math.min(FROM_YEAR, Math.floor((years.start ?? years.end ?? 0) / 1000) * 1000);
  const at = (year: number) => ((Math.max(first, Math.min(last, year)) - first) / (last - first)) * 100;
  const start = at(years.start ?? first);
  // Something gone, nobody recorded when, is not drawn as if it were still here
  const end = gone ? Math.min(start + 10, 100) : at(years.end ?? (years.start !== null ? last : first));
  return (
    <div className="mt-6" role="img" aria-label={`Its place in time: ${span(years.start, years.end)}`}>
      <div className="relative h-3 rounded-full bg-muted">
        <div className={cn("absolute inset-y-0 rounded-full", years.end === null ? "bg-gradient-to-r from-highlight to-highlight/10" : "bg-highlight")} style={{ left: `${start}%`, width: `max(${end - start}%, 0.75rem)` }} />
        {areas.map(({ start: from }, i) => from !== null && areas.length > 1 && <div key={i} className="absolute inset-y-0 w-0.5 bg-card" style={{ left: `${at(from)}%` }} />)}
      </div>
      <div className="relative mt-1 h-4 text-xs text-muted-foreground">
        {[first, 0, last].map((year, i) => (
          <span key={year} className="absolute whitespace-nowrap" style={{ left: `${at(year)}%`, transform: `translateX(-${i * 50}%)` }}>{year === last ? "Today" : formatYear(year || 1)}</span>
        ))}
      </div>
    </div>
  );
}

function Permalink({ stableId }: Pick<CorpusRecord, "stableId">) {
  const [copied, setCopied] = useState(false);
  const address = `${window.location.origin}${window.location.pathname}`;
  const copy = async () => {
    await navigator.clipboard.writeText(address).then(() => setCopied(true), () => window.prompt("Copy the address", address));
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground">Address, for citing it</summary>
      <div className="mt-1 flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all" data-testid="entity-canonical-value">{address.replace(/^https?:\/\//, "")}</code>
        <Button variant="ghost" size="sm" onClick={copy} aria-label={copied ? "Copied" : "Copy the address"} data-testid="entity-copy">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
      {stableId && <p className="mt-2 text-muted-foreground">Its lasting id, for use in data: <code className="break-words" data-testid="entity-stable-id">{stableId}</code></p>}
    </details>
  );
}
