import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { SourceNote } from "@/components/shared/SourceNote";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DetailDrawerContent, DetailDrawerHeader } from "@/components/ui/detail-drawer";
import { describeRecord } from "@/lib/describe-record";
import { namedLinks, recordPath, yearsOf, type CorpusRecord, type Provenance } from "@/lib/record";
import { languageName } from "@/lib/language-name";
import { familyLabel } from "@/lib/visualization/family-outline";
import { RecordFacts } from "./RecordFacts";

const FACTS = 6;
/** Of the records it is joined to, the kinds and the names in each that fit here. */
const GROUPS = 3;
const NAMES = 4;

/** What the map drew for the record: when, and who says so. */
export type Drawn = { label?: string; hand: boolean; place: boolean; provenance: Provenance };

/** The way to a record, which an embed must not open in the page that holds it. */
const To = ({ ref, ...link }: React.ComponentProps<"a"> & { href: string }) =>
  window.location.pathname === "/embed" ? <a ref={ref} {...link} target="_blank" rel="noopener" /> : <Link ref={ref} {...link} />;

/** A record beside the map it was chosen on: enough to know it, and the way to all of it. */
export function RecordPeek({ domain, id, name, drawn, also, onClose }: { domain: string; id: string; name: string; drawn?: Drawn; /** Said before all else */ also?: React.ReactNode; onClose: () => void }) {
  const { data: record, error, refetch } = useQuery<CorpusRecord>({ queryKey: ["/api/record", domain, id] });
  const unknown = /^404/.test(error?.message ?? "");
  const links = namedLinks(record?.links ?? []);
  const summary = record && (record.summary ?? describeRecord(record));
  const facts = (record?.facts ?? []).filter(({ label }) => label !== "A few of its signs" && !/code/i.test(label)).slice(0, FACTS);
  // The record says what may be done with the outline; the map has only the licence's short name
  const source = drawn && (record?.areas.find(({ provenance }) => provenance.sourceUrl === drawn.provenance.sourceUrl && provenance.license === drawn.provenance.license)?.provenance
    ?? (drawn.place && record ? record.provenance : drawn.provenance));
  return (
    <DetailDrawer isOpen onClose={onClose} label={record?.name ?? name}>
      <DetailDrawerHeader
        title={record?.name ?? name}
        subtitle={record && [record.kind, record.nativeName !== record.name && record.nativeName].filter(Boolean).join(" · ")}
        onClose={onClose}
      />
      <DetailDrawerContent className="space-y-5">
        {also}
        {unknown ? <p>{name} has no record of its own yet. This is only where it is drawn.</p> : error ? <LoadFailed what="This record" retry={refetch} /> : !record ? (
          <div className="space-y-3" role="status" aria-label="Loading the record">
            <div className="h-20 animate-pulse rounded bg-muted" /><div className="h-40 animate-pulse rounded bg-muted" />
          </div>
        ) : (
          <>
            {yearsOf(record.years) && <p className="text-highlight">{yearsOf(record.years)}</p>}
            {summary && <p className="font-serif text-lg leading-relaxed">{summary}</p>}
            {facts.length > 0 && <RecordFacts facts={facts} narrow />}
            {links.length > 0 && (
              <dl className="space-y-3">
                {links.slice(0, GROUPS).map(({ label, items, total }) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="flex flex-wrap gap-x-4">
                      {items.slice(0, NAMES).map((item) => (item.domain === null ? <span key={item.name}>{languageName(item.name)}</span> : (
                        <To key={`${item.domain}/${item.id}`} href={recordPath(item.domain, item.id)} className="text-primary hover:underline">{item.domain === "language-family" ? familyLabel(item.name) : item.name}</To>
                      )))}
                      {total > NAMES && <span className="text-muted-foreground">and {(total - NAMES).toLocaleString("en")} more</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
        {drawn && (
          <section className="space-y-2 text-sm">
            <h3 className="text-base">On the map</h3>
            <p className="text-muted-foreground">
              {drawn.place ? "The dot marks one place. Nobody has published an area for this language."
                : drawn.hand ? "A rough outline, drawn by hand from what historians say. No published map backs it."
                : drawn.label}
            </p>
            {record && source && <SourceNote provenance={source} />}
          </section>
        )}
        {!unknown && <Button asChild className="w-full"><To href={recordPath(domain, id)}>Open the full record<ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></To></Button>}
      </DetailDrawerContent>
    </DetailDrawer>
  );
}
