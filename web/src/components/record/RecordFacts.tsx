import type { CorpusRecord } from "@/lib/record";
import { factValues } from "@/lib/plain-values";
import { cn } from "@/lib/utils";

/** What a record says of itself, field by field. */
export function RecordFacts({ facts, narrow }: { facts: CorpusRecord["facts"]; narrow?: boolean }) {
  const told = facts.map((fact) => ({ label: fact.label, values: factValues(fact) })).filter(({ values }) => values.length > 0);
  return (
    <dl className="divide-y border-y">
      {told.map(({ label, values }) => (
        <div key={label} className={cn("grid gap-1 py-3", !narrow && "sm:grid-cols-[12rem_minmax(0,1fr)]")}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className={cn("break-words", !/code/i.test(label) && "first-letter:uppercase")}>
            {values.length > 1 && values.some((value) => value.length > 32)
              ? <ul className="space-y-1">{values.map((value, i) => <li key={i} className="first-letter:uppercase">{value}</li>)}</ul>
              : values.join(", ")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
