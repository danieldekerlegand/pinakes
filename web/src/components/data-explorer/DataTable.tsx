import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TABLES, fieldsOf, type Column, type Names } from "@/lib/data-explorer/columns";
import { rowsOf, type Row } from "@/lib/data-explorer/views";
import { recordPath } from "@/lib/record";
import { cn } from "@/lib/utils";

const PAGE = 100;

const NONE: string[] = [];

/** What the ids in a table stand for, once the records that they name are here. */
export function useNames(endpoints = NONE): { names: Names; pending: boolean } {
  // Same key as the page's own request, so what is already here is not fetched twice
  const named = useQueries({
    queries: endpoints.map((endpoint) => ({
      queryKey: ["data-explorer", endpoint],
      queryFn: async () => {
        const res = await fetch(endpoint);
        if (!res.ok) throw new Error(`Failed to load ${endpoint}`);
        return res.json();
      },
      staleTime: Infinity,
    })),
  });
  const pending = named.some((q) => q.isPending);
  const loaded = named.map((q) => q.dataUpdatedAt).join();
  const names = useMemo<Names>(() => {
    const all = new Map(endpoints.map((endpoint, i) =>
      [endpoint, new Map(rowsOf(named[i].data).map((r) => [String(r.id), r.name as string]))]));
    return (endpoint, id) => all.get(endpoint)?.get(id);
  }, [endpoints, loaded]);
  return { names, pending };
}

/** The records of a dataset in words, in the order of any column. `query` marks what was searched for. */
export function DataTable({ dataset, rows, query = "", className }: {
  dataset: string; rows: Row[]; query?: string; className?: string;
}) {
  const table = TABLES[dataset];
  const [order, setOrder] = useState<{ heading: string; down: boolean } | null>(null);
  const [shown, setShown] = useState(PAGE);

  const { names, pending } = useNames(table.names);

  const records = useMemo(() => rows.map(fieldsOf), [rows]);
  // A column that no record fills says nothing
  const columns = useMemo(
    () => [table.name, ...table.columns.filter((c) => records.some((r) => c.cell(r, names)))],
    [table, records, names],
  );
  const sorted = useMemo(() => {
    const by = columns.find((c) => c.heading === order?.heading);
    if (!by) return records;
    const keyed = records.map((row) => ({ row, key: by.order ? by.order(row) : by.cell(row, names) }));
    const none = (key: unknown) => key === null || key === "";
    keyed.sort((a, b) => {
      // What is not recorded comes last either way
      if (none(a.key) || none(b.key)) return Number(none(a.key)) - Number(none(b.key));
      const sign = typeof a.key === "number" ? a.key - (b.key as number) : a.key!.localeCompare(b.key as string);
      return order!.down ? -sign : sign;
    });
    return keyed.map(({ row }) => row);
  }, [records, columns, order, names]);

  if (pending) return <p className="p-8 text-center text-sm text-muted-foreground" role="status">Loading…</p>;
  if (records.length === 0) return <p className="p-8 text-center text-sm text-muted-foreground">Nothing matches.</p>;

  const turn = (column: Column) =>
    setOrder((was) => ({ heading: column.heading, down: was?.heading === column.heading ? !was.down : false }));

  return (
    <div className={cn("overflow-auto bg-card", className)} tabIndex={0} role="region" aria-label="The records">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {columns.map((column) => {
              const on = order?.heading === column.heading;
              const Arrow = order?.down ? ArrowDown : ArrowUp;
              return (
                <th key={column.heading} scope="col" aria-sort={on ? (order.down ? "descending" : "ascending") : undefined}
                  className={cn("whitespace-nowrap border-b border-border font-medium text-foreground", column.number ? "text-right" : "text-left")}>
                  <button type="button" onClick={() => turn(column)} className="inline-flex min-h-10 items-center gap-1 px-3 hover:text-primary">
                    {column.heading}
                    {on && <Arrow className="h-3.5 w-3.5" aria-hidden />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, shown).map((row, i) => {
            const page = table.record?.(row);
            return (
              <tr key={i} data-mark className="border-b border-border align-top hover:bg-accent">
                {columns.map((column, c) => {
                  const words = column.cell(row, names);
                  const marked = <Marked text={words} query={query} />;
                  if (c === 0) {
                    return (
                      <th key={column.heading} scope="row" className="min-w-[9rem] max-w-[16rem] px-3 py-2 text-left font-medium text-foreground">
                        {page ? <Link href={recordPath(...page)} className="text-primary hover:underline">{marked}</Link>
                          : marked}
                      </th>
                    );
                  }
                  return (
                    <td key={column.heading} title={words.length > 60 ? words : undefined}
                      className={cn("max-w-[20rem] px-3 py-2 text-muted-foreground", column.number ? "whitespace-nowrap text-right tabular-nums" : words.length > 24 && "min-w-[12rem]")}>
                      <span className="line-clamp-2">{marked}</span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {sorted.length > shown && (
        <div className="sticky left-0 flex flex-wrap items-center gap-3 p-3 text-sm text-muted-foreground">
          Showing {shown.toLocaleString("en")} of {sorted.length.toLocaleString("en")}
          <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, sorted.length - shown)} more</Button>
        </div>
      )}
    </div>
  );
}

function Marked({ text, query }: { text: string; query: string }) {
  const wanted = query.trim().toLowerCase();
  const at = wanted ? text.toLowerCase().indexOf(wanted) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark className="rounded-sm bg-highlight/40 px-0.5 text-foreground">{text.slice(at, at + wanted.length)}</mark>{text.slice(at + wanted.length)}</>;
}
