import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useGraphAvailability } from "@/hooks/use-graph-availability";
import { CYPHER_PRESETS, DATALOG_PRESETS, cypherToTable, datalogToTable, type ConsolePreset, type ConsoleTable, type CypherResult, type DatalogResult } from "@/lib/graph/research-console";

async function ask<T>(address: string, body: object): Promise<T> {
  const res = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new Error(answer?.detail || answer?.error || `The graph answered ${res.status}.`);
  return answer as T;
}

/** Why a Datalog query that was accepted still has nothing to show, or what the graph warned of. */
type Answer = { table: ConsoleTable; trouble: string | null; warnings: string[] };
const LANGUAGES: { id: string; name: string; presets: ConsolePreset[]; run: (query: string) => Promise<Answer> }[] = [
  {
    id: "datalog", name: "Datalog", presets: DATALOG_PRESETS,
    run: async (goal) => {
      const answer = await ask<DatalogResult>("/api/graph/datalog", { goal });
      const table = datalogToTable(answer);
      return { table: { ...table, columns: DATALOG_PRESETS.find(({ query }) => query === goal)?.columns ?? table.columns }, trouble: answer.ran ? null : answer.error ?? answer.reason ?? "The query did not run.", warnings: answer.problems.filter((problem) => !/explanatory comment/.test(problem)) }; // that one is for whoever adds a query to the library
    },
  },
  {
    id: "cypher", name: "Cypher", presets: CYPHER_PRESETS,
    run: async (query) => ({ table: cypherToTable(await ask<CypherResult>("/api/graph/cypher", { query })), trouble: null, warnings: [] }),
  },
];

/** For people who write queries: Datalog with the atlas's own rules of descent and time, or Cypher. Neither can change anything. */
export default function AdvancedToolsPage() {
  return (
    <div className="page" data-testid="advanced-tools-page">
      <h1 className="text-4xl">Query the graph</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">Ask the graph under the atlas your own questions. Datalog knows the rules of descent, time and place; Cypher reads the links as they are. A query can read everything and change nothing.</p>
      <Tabs defaultValue="datalog" className="mt-8">
        <TabsList className="h-auto w-full justify-start gap-6 rounded-none border-b bg-transparent p-0">
          {LANGUAGES.map(({ id, name }) => <TabsTrigger key={id} value={id} className="rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-2 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">{name}</TabsTrigger>)}
        </TabsList>
        {LANGUAGES.map((language) => <TabsContent key={language.id} value={language.id} className="mt-6"><Console {...language} /></TabsContent>)}
      </Tabs>
    </div>
  );
}

function Console({ name, presets, run }: (typeof LANGUAGES)[number]) {
  const [query, setQuery] = useState(presets[0].query);
  const graph = useGraphAvailability();
  const open = graph.isEnabled("sidecar");
  const { mutate, data, error, isPending } = useMutation({ mutationFn: run });
  // The first example answers by itself, so that a reader sees what an answer looks like
  useEffect(() => { if (open) mutate(presets[0].query); }, [open, mutate, presets]);
  const trouble = error?.message ?? data?.trouble;
  return (
    <div>
      <p className="mb-2 font-medium" id={`${name}-examples`}>Start from an example</p>
      <ul className="flex flex-wrap gap-2" aria-labelledby={`${name}-examples`}>
        {presets.map((preset) => (
          <li key={preset.label}><button type="button" onClick={() => { setQuery(preset.query); if (open) mutate(preset.query); }} aria-pressed={query === preset.query} className="rounded-full border border-input px-4 py-2 text-left hover:border-primary aria-pressed:border-primary aria-pressed:bg-accent">{preset.label}</button></li>
        ))}
      </ul>
      <label className="mt-6 block font-medium">Your query
        <Textarea value={query} onChange={(event) => setQuery(event.target.value)} rows={8} spellCheck={false} className="mt-2 font-mono text-sm font-normal" />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button size="lg" onClick={() => mutate(query)} disabled={!open || isPending || !query.trim()}>{isPending ? "Running" : "Run it"}</Button>
        {!open && <p role="status">{graph.unavailableReason("sidecar")}</p>}
      </div>
      {isPending ? <p role="status" className="mt-8 text-muted-foreground">Loading the answer</p> : trouble ? (
        <div role="alert" className="mt-6">
          <p className="break-words border-l-2 border-destructive pl-3 font-mono text-sm text-destructive">{trouble}</p>
          {error && <Button variant="outline" className="mt-3" onClick={() => mutate(query)}>Try again</Button>}
        </div>
      ) : data && (
        <section className="mt-8" aria-label="Answer">
          {data.warnings.map((warning) => <p key={warning} className="mb-2 border-l-2 border-highlight pl-3 text-sm">{warning}</p>)}
          {data.table.rows.length === 0 ? <p className="text-lg">Nothing in the graph fits.</p> : (
            <div className="max-h-96 overflow-auto rounded-lg border" tabIndex={0} role="region" aria-label="Rows of the answer">
              <table className="w-full text-sm">
                <thead><tr>{data.table.columns.map((column) => <th key={column} className="border-b bg-card px-4 py-2 text-left font-medium">{column}</th>)}</tr></thead>
                <tbody>{data.table.rows.map((row, i) => <tr key={i} className="border-b last:border-0">{data.table.columns.map((column, j) => <td key={column} className="px-4 py-2">{typeof row[j] === "string" && /^([A-Z][a-z]+){2,}$/.test(row[j] as string) ? (row[j] as string).replace(/(?<=[a-z])[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`) : row[j]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
