import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { coverageSummary, filterCoverage, formatDuration, sortJobs } from "@/lib/acquisition-jobs";
import { recordPath } from "@/lib/record";
import { apiRequest, STALE_TIMES } from "@/lib/queryClient";
import type { ScrapingJob } from "@contracts/types";

type WordList = { languageId: string; languageName: string; wordCount: number; totalBaseWords: number; coveragePercent: number };
type Choice = { id: string; label: string; description: string };

const STATUS: Record<string, string> = { running: "Running", pending: "Waiting", completed: "Done", failed: "Failed" };
const SHOWN = 60;

/** One source to fetch from: what to fetch, how many, go. */
function Fetch({ name, about, choose, choices, most, seek, address, body }: {
  name: string; about: string; choose: string; choices: Choice[]; most: string; seek?: string; address: string;
  body: (choice: string, limit: number | undefined, query: string | undefined) => object;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState("");
  const [limit, setLimit] = useState(most);
  const [query, setQuery] = useState("");
  const count = Number(limit);
  const start = useMutation({
    mutationFn: () => apiRequest("POST", address, body(choice, count > 0 ? Math.floor(count) : undefined, query.trim() || undefined)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/scraping-jobs"] });
      toast({ title: "Started", description: "What it finds will wait for review." });
    },
    onError: (error) => toast({ title: "It could not be started", description: error.message, variant: "destructive" }),
  });
  const chosen = choices.find(({ id }) => id === choice);
  return (
    <form className="flex flex-col rounded-lg border bg-card p-6" onSubmit={(event) => { event.preventDefault(); start.mutate(); }}>
      <h2 className="text-2xl">{name}</h2>
      <p className="mt-1 text-muted-foreground">{about}</p>
      <div className="mt-5 flex-1 space-y-4">
        <div>
          <span className="mb-1.5 block text-sm font-medium">{choose}</span>
          <Select value={choice} onValueChange={setChoice}>
            <SelectTrigger aria-label={choose}><SelectValue placeholder="Choose one" /></SelectTrigger>
            <SelectContent>{choices.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
          </Select>
          {chosen && <p className="mt-1.5 text-sm text-muted-foreground">{chosen.description}</p>}
        </div>
        {seek && <label className="block text-sm font-medium">Only about<Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`For example, ${seek}`} className="mt-1.5" /></label>}
        <label className="block text-sm font-medium">At most, in records<Input type="number" min={1} value={limit} onChange={(event) => setLimit(event.target.value)} className="mt-1.5 w-32" /></label>
      </div>
      <Button type="submit" className="mt-6 self-start" disabled={!choice || start.isPending}>{start.isPending ? "Starting…" : "Fetch"}</Button>
      {!choice && <p className="mt-2 text-sm text-muted-foreground">Choose what to fetch first.</p>}
    </form>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-12"><h2 className="text-2xl">{title}</h2>{children}</section>;

/** For those who keep the atlas: fetch new records, see what was fetched, and which languages have word lists. */
export default function ScraperDashboard() {
  const [filter, setFilter] = useState<"all" | "scraped" | "unscraped">("scraped");
  const [all, setAll] = useState(false);
  const { data: jobs, isError: noJobs, refetch: askJobs } = useQuery<ScrapingJob[]>({ queryKey: ["/api/scraping-jobs"], refetchInterval: 2000, staleTime: STALE_TIMES.realtime });
  const { data: lists, isError: noLists, refetch: askLists } = useQuery<WordList[]>({ queryKey: ["/api/scraping/coverage"], staleTime: STALE_TIMES.derived });
  const { data: wikidata } = useQuery<{ categories: (Omit<Choice, "id"> & { domain: string })[] }>({ queryKey: ["/api/scraping/engine/categories"], staleTime: STALE_TIMES.static });
  const { data: archives } = useQuery<{ sources: Choice[] }>({ queryKey: ["/api/scraping/archaeology/sources"], staleTime: STALE_TIMES.static });

  const { scraped } = coverageSummary(lists ?? []);
  const shown = filterCoverage(lists ?? [], filter).sort((a, b) => b.wordCount - a.wordCount || a.languageName.localeCompare(b.languageName));
  const active = sortJobs(jobs ?? []).active.length;

  return (
    <div className="page">
      <h1 className="text-4xl" data-testid="page-title">Word lists</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">Which languages the atlas has everyday words of, and how many. Choose a language to read them.</p>

      <section className="mt-8" aria-label="Languages with words">
        {noLists ? <LoadFailed what="The word lists" retry={askLists} /> : !lists ? <p className="mt-3 text-muted-foreground" role="status">Loading…</p> : (
          <>
            <p className="mt-1 text-muted-foreground">{scraped.toLocaleString('en')} languages have words on record, those with the most first.</p>
            <Select value={filter} onValueChange={(value) => { setFilter(value as typeof filter); setAll(false); }}>
              <SelectTrigger aria-label="Languages to show" className="mt-4 w-56" data-testid="coverage-filter"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="scraped">With words</SelectItem><SelectItem value="unscraped">Without words</SelectItem><SelectItem value="all">All languages</SelectItem></SelectContent>
            </Select>
            <ul className="mt-4 grid gap-x-10 md:grid-cols-2">
              {(all ? shown.slice(0, 1000) : shown.slice(0, SHOWN)).map(({ languageId, languageName, wordCount, totalBaseWords, coveragePercent }) => (
                <li key={languageId} className="grid grid-cols-[minmax(0,1fr)_6rem_5rem] items-center gap-4 border-b py-2">
                  <Link href={recordPath("language", languageId)} className="truncate text-primary hover:underline">{languageName}</Link>
                  <span className="h-1.5 rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-primary" style={{ width: `${coveragePercent}%` }} /></span>
                  <span className="text-right tabular-nums text-muted-foreground" title={`of ${totalBaseWords.toLocaleString('en')} looked for`}>{wordCount.toLocaleString('en')}</span>
                </li>
              ))}
            </ul>
            {shown.length > SHOWN && !all && <Button variant="outline" className="mt-4" onClick={() => setAll(true)}>{shown.length > 1000 ? "Show the first 1,000" : `Show all ${shown.length}`}</Button>}
          </>
        )}
      </section>

      <Section title="Fetch what is missing">
        <p className="mt-1 max-w-[60ch] text-muted-foreground">For the people who look after the atlas. What is found keeps its source and waits for a person to review it; nothing goes straight into the atlas.</p>
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <Fetch name="From Wikidata" about="Peoples, places, persons and goods." choose="What to fetch" most="500" address="/api/scraping/engine"
          choices={(wikidata?.categories ?? []).map(({ domain, label, description }) => ({ id: domain, label, description }))} body={(domain, limit) => ({ domain, limit })} />
        <Fetch name="From archaeology archives" about="Sites, with where they lie and when they were lived in." choose="Archive" most="50" seek="Neolithic Anatolia" address="/api/scraping/archaeology"
          choices={archives?.sources ?? []} body={(source, limit, query) => ({ source, limit, query })} />
      </div>
      </Section>

      <Section title="What was fetched">
        {noJobs ? <LoadFailed what="The list" retry={askJobs} /> : !jobs ? <p className="mt-3 text-muted-foreground" role="status">Loading…</p> : jobs.length === 0 ? (
          <p className="mt-3 text-muted-foreground">Nothing since the atlas was last started.</p>
        ) : (
          <>
            <p className="mt-1 text-muted-foreground" role="status">{active > 0 ? `${active} running now` : "Nothing is running now"}</p>
            <ul className="mt-4 divide-y border-y">
              {jobs.map((job) => (
                <li key={job.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3" data-testid={`job-row-${job.id}`}>
                  <span className="font-medium">{job.languageId}</span>
                  <span className="flex-1 text-muted-foreground">{job.errorMessage ?? job.statusMessage}</span>
                  <span>{job.completedWords ?? 0} of {job.totalWords ?? 0}</span>
                  <span className={job.status === "failed" ? "text-destructive" : "text-muted-foreground"}>{STATUS[job.status] ?? job.status}{job.startedAt ? `, ${formatDuration(job.startedAt, job.completedAt)}` : ""}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </div>
  );
}
