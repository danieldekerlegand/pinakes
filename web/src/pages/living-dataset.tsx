/** How old, how free and how citable the atlas's data is; and, for those who keep it, fetching and releasing. */
import { SET_NAMES } from "@/lib/data-explorer/set-names";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

type Status = {
  freshness: {
    datasets: { name: string; file: string; recordCount: number; datedRecords: number; lastModified: string | null; staleness: "fresh" | "aging" | "stale" | "undated" }[];
    totalDatasets: number;
    totalRecords: number;
    /** How many rows are under each licence, most first. */
    licences: Record<string, number>;
  };
  currentRelease: { version: string; doi: string | null; doiUrl: string | null; releaseDate: string | null; totalRows: number | null; license: string | null; released: boolean };
  releaseCadence: { nextReleaseDate: string | null };
  ingestion: { intervalDays: number; entries: { domain: string; label: string; lastIngested: string | null }[]; dueCount: number };
};

const LICENCES: Record<string, string> = { few: "Other licenses", unknown: "Not recorded", "CC0-1.0": "CC0: free for any use" };
const day = (date: string) => new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export default function LivingDatasetPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery<Status>({ queryKey: ["/api/living-dataset/status"] });
  const settle = {
    onError: (error: Error) => toast({ title: "It did not work", description: error.message, variant: "destructive" }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["/api/living-dataset/status"] }),
  };
  const fetching = useMutation({
    ...settle,
    mutationFn: async () => (await apiRequest("POST", "/api/living-dataset/ingest", {})).json(),
    onSuccess: ({ ran, totalQueued }: { ran: unknown[]; totalQueued: number }) => toast({ title: ran.length === 0 ? "Everything was looked for lately" : `${totalQueued.toLocaleString('en')} records found`, description: ran.length === 0 ? undefined : "They wait for review." }),
  });
  const releasing = useMutation({
    ...settle,
    mutationFn: async () => (await apiRequest("POST", "/api/living-dataset/release", {})).json(),
    onSuccess: ({ release }: { release: { version: string; doi: string | null } }) => toast({ title: `Version ${release.version} is out`, description: release.doi ? `Its DOI is ${release.doi}.` : "It has no DOI: no Zenodo key is set up." }),
  });
  const busy = fetching.isPending || releasing.isPending;

  return (
    <div className="page" data-testid="living-dataset-page">
      <h1 className="text-4xl">Data releases</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">How much there is, under what license, and how long ago its sources were read.</p>
      {isError ? (
        <div className="mt-10 space-y-4" role="alert"><p>The state of the data could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      ) : !data ? (
        <div className="mt-10 h-72 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading" />
      ) : (
        <>
          <Licences rows={data.freshness.licences} total={data.freshness.totalRecords} sets={data.freshness.totalDatasets} />

          <section className="mt-12" data-testid="freshness-card">
            <h2 className="text-2xl">When the sources were read</h2>
            <p className="mt-1 max-w-[65ch] text-muted-foreground">Each set is as old as the newest source read for it. Some records do not say when that was. This counts every file kept, working lists too, so it comes to more than <Link href="/?panel=data-overview" className="text-primary underline">what the atlas holds</Link>.</p>
            <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Sets of data">
              <table className="w-full text-left">
                <thead className="border-b text-sm text-muted-foreground"><tr><th className="py-2 pr-4 font-normal">Set</th><th className="py-2 pr-4 text-right font-normal">Records</th><th className="hidden py-2 pr-4 text-right font-normal sm:table-cell">With a date</th><th className="py-2 font-normal sm:pl-10">Newest source read</th></tr></thead>
                <tbody>
                  {data.freshness.datasets.filter(({ file }) => file !== "genai-prompts.tsv").sort((a, b) => b.recordCount - a.recordCount).map(({ file, name, recordCount, datedRecords, lastModified }) => (
                    <tr key={file} className="border-b">
                      <td className="py-2 pr-4">{SET_NAMES[file] ?? name[0] + name.slice(1).toLowerCase()}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{recordCount.toLocaleString('en')}</td>
                      <td className="hidden py-2 pr-4 text-right tabular-nums text-muted-foreground sm:table-cell">{datedRecords.toLocaleString('en')}</td>
                      <td className="py-2 text-muted-foreground sm:pl-10">{lastModified ? day(lastModified) : "Not recorded"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="mt-12 grid gap-10 md:grid-cols-2">
            <section data-testid="release-card">
              <h2 className="text-2xl">To cite</h2>
              {data.currentRelease.released ? (
                <p className="mt-2 text-muted-foreground">
                  Version {data.currentRelease.version}{data.currentRelease.releaseDate && `, ${day(data.currentRelease.releaseDate)}`}{data.currentRelease.totalRows != null && `, ${data.currentRelease.totalRows.toLocaleString('en')} records`}{data.currentRelease.license && `, ${data.currentRelease.license}`}.{" "}
                  {data.currentRelease.doiUrl && <a className="text-primary underline" href={data.currentRelease.doiUrl} target="_blank" rel="noreferrer">{data.currentRelease.doi}</a>}
                  {data.releaseCadence.nextReleaseDate && ` The next is due on ${day(data.releaseCadence.nextReleaseDate)}.`}
                </p>
              ) : <p className="mt-2 text-muted-foreground">Nothing released yet. Until then, cite the source each record names.</p>}
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" className="mt-4" disabled={busy} data-testid="mint-release">{releasing.isPending ? "Releasing…" : "Release a version"}</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Release a version of the data?</AlertDialogTitle>
                    <AlertDialogDescription>If a Zenodo key is set up, it is published there with a DOI, which cannot be taken back. {(data.freshness.licences.unknown ?? 0).toLocaleString('en')} records have no license on record.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Not now</AlertDialogCancel><AlertDialogAction onClick={() => releasing.mutate()}>Release it</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </section>
            <section data-testid="ingestion-card">
              <h2 className="text-2xl">To renew</h2>
              <p className="mt-2 text-muted-foreground">Four kinds of record can be looked for again on Wikidata after {data.ingestion.intervalDays} days. What is found waits for review.</p>
              <ul className="mt-3">
                {data.ingestion.entries.map(({ domain, label, lastIngested }) => <li key={domain} className="flex justify-between gap-4 border-b py-2" data-testid={`ingestion-${domain}`}><span>{label}</span><span className="text-muted-foreground">{lastIngested ? day(lastIngested) : "Not yet"}</span></li>)}
              </ul>
              <Button variant="outline" className="mt-4" onClick={() => fetching.mutate()} disabled={busy || data.ingestion.dueCount === 0} data-testid="run-ingestion">{fetching.isPending ? "Looking…" : "Look again"}</Button>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/** What share of the records may be used how: unrecorded licences are the finding, so they come first and in the plain colour of a gap. */
function Licences({ rows, total, sets }: { rows: Record<string, number>; total: number; sets: number }) {
  const few = Object.entries(rows).filter(([, count]) => count < total * 0.001);
  const shown: [string, number][] = few.length > 1 ? [...Object.entries(rows).filter(([licence]) => !few.some(([other]) => other === licence)), ["few", few.reduce((sum, [, count]) => sum + count, 0)]] : Object.entries(rows);
  return (
    <section className="mt-10" data-testid="licences">
      <p className="font-serif text-3xl font-semibold">{total.toLocaleString('en')} records</p>
      <p className="mt-1 max-w-[65ch] text-muted-foreground">in {sets} sets. For {Math.round(((rows.unknown ?? 0) / total) * 100)}% of them nobody has written down yet what the source allows: check with the source before you reuse those. The rest are free to use, most with credit.</p>
      <h2 className="mt-8 text-2xl">What you may reuse</h2>
      <ul className="mt-4 space-y-3">
        {shown.map(([licence, count]) => (
          <li key={licence} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 sm:grid-cols-[14rem_minmax(0,1fr)_9rem] sm:items-center">
            <span>{LICENCES[licence] ?? licence.replace(/-(?=\d)/, " ")}{licence.startsWith("CC-BY") && <span className="block text-sm text-muted-foreground">{licence.startsWith("CC-BY-SA") ? "Free with credit, shared alike" : "Free with credit"}</span>}</span>
            <span className="order-last col-span-2 h-2 rounded-full bg-muted sm:order-none sm:col-span-1" aria-hidden="true"><span className={`block h-full min-w-1 rounded-full ${licence === "unknown" ? "bg-muted-foreground" : "bg-primary"}`} style={{ width: `${(count / total) * 100}%` }} /></span>
            <span className="text-right tabular-nums text-muted-foreground">{count.toLocaleString('en')}</span>
          </li>
        ))}
      </ul>
      <Button asChild className="mt-6"><Link href="/?panel=data-overview">See and download the sets</Link></Button>
    </section>
  );
}
