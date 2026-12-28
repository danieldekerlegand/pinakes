import type { CorpusRecord } from "@/lib/record";
import { cn } from "@/lib/utils";

const countryNames = new Intl.DisplayNames("en", { type: "region", fallback: "code" });
const country = (code: string) => (/^[A-Z]{2}$/.test(code) ? countryNames.of(code)! : code);

/** 60000000 as "60,000,000"; years and codes are left as they are. */
const readable = (value: string) => (/^\d{5,}$/.test(value) ? Number(value).toLocaleString("en") : value.replace(/_/g, " "));

/** What a record says of itself, field by field. */
export function RecordFacts({ facts, narrow }: { facts: CorpusRecord["facts"]; narrow?: boolean }) {
  return (
    <dl className="divide-y border-y">
      {facts.map(({ label, values }) => (
        <div key={label} className={cn("grid gap-1 py-3", !narrow && "sm:grid-cols-[12rem_minmax(0,1fr)]")}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className={cn("break-words", !/code/i.test(label) && "first-letter:uppercase")}>{values.map((value) => (label === "Countries" ? country(value) : readable(value))).join(", ")}</dd>
        </div>
      ))}
    </dl>
  );
}
