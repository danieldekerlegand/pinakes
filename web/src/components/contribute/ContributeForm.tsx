import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Choice } from "@/components/quiz/Choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSearch } from "@/hooks/use-search";
import type { CorpusRecord } from "@/lib/record";
import { describeHit, kindName } from "@/lib/search-facets";
import { HOW_SURE, NEW_KINDS, readPoint, statements } from "./types";

export type About = { type: string; id: string };
const OTHER = "Something else";

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}{hint && <span className="font-normal text-muted-foreground"> {hint}</span>}</label>
      {children(id)}
    </div>
  );
}

/** One form for a record that is missing and for one that is wrong. */
export function ContributeForm({ about }: { about: About | null }) {
  const [mode, setMode] = useState<"add" | "correct">(about ? "correct" : "add");
  const [sent, setSent] = useState(0);
  if (sent) {
    return (
      <div role="status">
        <h2 className="text-2xl">Thank you</h2>
        <p className="mt-2 max-w-[60ch] text-lg text-muted-foreground">It now waits for someone to check it against your source. The atlas stays as it is until then.</p>
        <Button className="mt-5" size="lg" onClick={() => setSent(0)}>Send another</Button>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <Choice title="What did you find?" options={[{ value: "add", label: "Something is missing" }, { value: "correct", label: "Something is wrong" }]} value={mode} onChange={setMode} />
      <Fields key={mode} mode={mode} about={about} onSent={() => setSent(Date.now())} />
    </div>
  );
}

function Fields({ mode, about, onSent }: { mode: "add" | "correct"; about: About | null; onSent: () => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState("civilization");
  const [picked, setPicked] = useState(about);
  const [statement, setStatement] = useState("");
  const [text, setText] = useState({ name: "", region: "", special: "", description: "", value: "", source: "", url: "", by: "" });
  const [sure, setSure] = useState(70);
  const [problem, setProblem] = useState("");
  const { data: record, isError } = useQuery<CorpusRecord>({ queryKey: [`/api/record/${picked?.type}/${encodeURIComponent(picked?.id ?? "")}`], enabled: picked !== null });
  const input = (key: keyof typeof text) => ({
    value: text[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText({ ...text, [key]: event.target.value }),
  });
  const { field, ask, example } = NEW_KINDS[kind];
  const said = record ? statements(record) : [];
  const current = said.find(({ label }) => label === statement)?.value;

  const send = useMutation({
    mutationFn: async (body: object) => {
      const res = await fetch("/api/contributions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(res.status === 429 ? "That is a lot at once. Try again in a minute." : res.status === 401 ? "This atlas takes contributions only from people with a key." : "It could not be sent. Try again.");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/contributions"] });
      onSent();
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const point = field === "coordinates" ? readPoint(text.special) : null;
    if (mode === "add" && field === "coordinates" && !point) return setProblem("Give the place as two numbers, such as 30.33, 35.44.");
    if (mode === "correct" && !statement) return setProblem("Choose what is wrong with it.");
    setProblem("");
    const shared = { sources: [{ title: text.source.trim(), url: text.url.trim() || undefined }], confidence: sure, contributorName: text.by.trim() || undefined };
    if (mode === "add") {
      return send.mutate({
        ...shared, entityType: kind, action: "add",
        entityData: { name: text.name.trim(), region: text.region.trim(), description: text.description.trim() || undefined, ...(field && { [field]: point ?? text.special.trim() }) },
      });
    }
    const where = { ...shared, entityType: picked!.type, entityId: picked!.id };
    const value = text.value.trim();
    send.mutate(statement === OTHER
      ? { ...where, action: "flag", entityData: { name: record?.name, issue: value } }
      : { ...where, action: "edit", fieldName: statement, currentValue: current, suggestedValue: value, entityData: { name: record?.name, [statement]: value } });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      {mode === "add" ? (
        <>
          <Field label="What is it?">{(id) => (
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id={id} className="h-11 text-base"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(NEW_KINDS).map(([value, { label }]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Its name">{(id) => <Input id={id} required {...input("name")} className="h-11 md:text-base" />}</Field>
          <Field label="Which part of the world">{(id) => <Input id={id} required {...input("region")} placeholder="Upper Nile valley" className="h-11 md:text-base" />}</Field>
          {field && <Field label={ask!}>{(id) => <Input id={id} required {...input("special")} placeholder={example} className="h-11 md:text-base" />}</Field>}
          <Field label="What should people know about it?" hint="(if you like)">{(id) => <Textarea id={id} {...input("description")} rows={3} className="md:text-base" />}</Field>
        </>
      ) : !picked ? (
        <FindRecord onPick={(hit) => { setPicked(hit); setStatement(""); }} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-4 rounded-lg border bg-card px-4 py-3">
            <p><span className="block text-sm text-muted-foreground">{record?.kind ?? kindName(picked.type)}</span><span className="text-lg font-medium">{record?.name ?? (isError ? "This record could not be loaded" : "Loading")}</span></p>
            <Button type="button" variant="ghost" onClick={() => { setPicked(null); setStatement(""); }}>Choose another</Button>
          </div>
          {record && (
            <Field label="What is wrong with it?">{(id) => (
              <Select value={statement} onValueChange={setStatement}>
                <SelectTrigger id={id} className="h-11 text-base"><SelectValue placeholder="Choose one" /></SelectTrigger>
                <SelectContent>
                  {said.map(({ label, value }) => <SelectItem key={label} value={label}>{label}: {value.length > 40 ? `${value.slice(0, 40)}…` : value}</SelectItem>)}
                  <SelectItem value={OTHER}>{OTHER}</SelectItem>
                </SelectContent>
              </Select>
            )}</Field>
          )}
          {statement && (
            <Field label={statement === OTHER ? "Tell us what it is" : "What should it say?"}>{(id) => <Textarea id={id} required {...input("value")} rows={statement === OTHER ? 4 : 2} className="md:text-base" />}</Field>
          )}
        </>
      )}

      {(mode === "add" || picked) && (
        <>
          <fieldset className="space-y-3 border-t pt-6">
            <legend className="float-left mb-3 w-full font-medium">How do you know? <span className="font-normal text-muted-foreground">A book, a paper or a page that says so.</span></legend>
            <Input required aria-label="Title of the source" placeholder="Title and author" {...input("source")} className="h-11 md:text-base" />
            <Input type="url" aria-label="Its address on the web, if it has one" placeholder="https:// (if it is on the web)" {...input("url")} className="h-11 md:text-base" />
          </fieldset>
          <Choice title="How sure are you?" options={HOW_SURE} value={sure} onChange={setSure} />
          <Field label="Your name" hint="(if you want credit)">{(id) => <Input id={id} autoComplete="name" {...input("by")} className="h-11 max-w-sm md:text-base" />}</Field>
          {(problem || send.isError) && <p role="alert" className="text-destructive">{problem || send.error?.message}</p>}
          <Button type="submit" size="lg" disabled={send.isPending || (mode === "correct" && !record)}>{send.isPending ? "Sending" : "Send it in"}</Button>
        </>
      )}
    </form>
  );
}

function FindRecord({ onPick }: { onPick: (record: About) => void }) {
  const [text, setText] = useState("");
  const { hits, waiting, failed } = useSearch(text);
  // A word has no page of its own to correct
  const records = hits.filter(({ entityType, source }) => entityType !== "word" && source !== "graph");
  return (
    <Field label="Which record?">{(id) => (
      <>
        <Input id={id} type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Search by name" className="h-11 md:text-base" />
        {text.trim() && (
          <ul className="mt-2 max-h-80 divide-y overflow-y-auto rounded-lg border bg-card" aria-label="Records found">
            {records.map((hit) => (
              <li key={`${hit.entityType} ${hit.id}`}>
                <button type="button" onClick={() => onPick({ type: hit.entityType, id: hit.id })} className="block w-full px-4 py-2.5 text-left hover:bg-accent">
                  <span className="block font-medium">{hit.displayName}</span>
                  <span className="block truncate text-sm text-muted-foreground">{[kindName(hit.entityType), describeHit(hit)].filter(Boolean).join(", ")}</span>
                </button>
              </li>
            ))}
            {records.length === 0 && <li className="px-4 py-3 text-muted-foreground" role="status">{failed ? "The search did not answer. Try again." : waiting ? "Searching" : "Nothing on record has that name."}</li>}
          </ul>
        )}
      </>
    )}</Field>
  );
}
