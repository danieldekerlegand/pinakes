import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { formatYear } from "@/lib/data-explorer/format-year";
import { latLng } from "@/lib/lat-lng";
import { kindName } from "@/lib/search-facets";
import { cn } from "@/lib/utils";

type Field = { field: string; value: unknown; confidence: number | null; lowConfidence: boolean };
type Draft = { id: string; entityType: string; aiSource: string | null; submittedAt: string; fields: Field[]; promotable: boolean };
type Decision = { decision: "accept" } | { decision: "edit"; value: string } | { decision: "reject" };

const LABELS: Record<string, string> = { timePeriodStart: "Began", timePeriodEnd: "Ended", timePeriodLabel: "Period", coordinates: "Place", nativeName: "Own name" };
const FROM: Record<string, string> = { "text-extractor": "read from a text", "url-extractor": "read from a web page" };
const CHOICES = [{ value: "accept", label: "Keep" }, { value: "edit", label: "Change" }, { value: "reject", label: "Leave out" }] as const;

/** `associatedLanguageIds` as "Associated language ids", when nothing better is known. */
const labelOf = (field: string) => LABELS[field] ?? field.charAt(0).toUpperCase() + field.slice(1).replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);

function say(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number" && /^timePeriod(Start|End)$/.test(field)) return formatYear(value).replace(",", "");
  if (field === "coordinates" && typeof value === "object" && "lat" in value && "lng" in value) return latLng({ lat: Number(value.lat), lng: Number(value.lng) });
  if (Array.isArray(value)) return value.map(String).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Drafts a model wrote, for a person to read part by part. Nothing in one counts until then. */
export default function AiReviewPage() {
  const [reviewer, setReviewer] = useState("");
  const { data, isPending, isError, refetch } = useQuery<{ drafts: Draft[] }>({ queryKey: ["/api/ai-review", { status: "pending" }] });
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-4xl">AI drafts</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted-foreground">A model drafted these records from a text or a web page. Read each part against its source: only what you keep goes into the atlas, under your name.</p>
      {isError ? (
        <div className="mt-10 space-y-3" role="alert"><p className="text-lg">The drafts could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      ) : isPending ? (
        <div className="mt-10 h-48 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the drafts" />
      ) : data.drafts.length === 0 ? (
        <p className="mt-10 text-lg">No draft is waiting. When one is, <Link href="/contribute" className="text-primary underline underline-offset-2">Contribute</Link> lists it with what people have sent in.</p>
      ) : (
        <>
          <label className="mt-8 block max-w-sm font-medium">Your name<Input value={reviewer} onChange={(event) => setReviewer(event.target.value)} autoComplete="name" className="mt-1.5 h-11 font-normal md:text-base" /></label>
          {data.drafts.map((draft) => <DraftForm key={draft.id} draft={draft} reviewer={reviewer.trim()} />)}
        </>
      )}
    </div>
  );
}

function DraftForm({ draft, reviewer }: { draft: Draft; reviewer: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const name = say("name", draft.fields.find(({ field }) => field === "name")?.value) || "Unnamed";
  const undecided = draft.fields.filter(({ field }) => !decisions[field]).length;
  const review = useMutation({
    mutationFn: async (decision: "approved" | "rejected") => {
      const res = await fetch(`/api/ai-review/${draft.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, reviewer, fields: decisions }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "Try again.");
    },
    onSuccess: (_, decision) => {
      toast({ title: decision === "approved" ? `${name} is in the atlas` : `The draft of ${name} is gone` });
      void queryClient.invalidateQueries({ queryKey: ["/api/ai-review"] });
    },
  });
  const missing = [
    undecided > 0 && draft.promotable && `Decide on ${undecided} more ${undecided === 1 ? "part" : "parts"}`,
    !reviewer && "Give your name above",
  ].filter(Boolean);
  return (
    <section className="mt-12" aria-label={name} data-testid={`ai-draft-${draft.id}`}>
      <p className="text-sm text-muted-foreground">{kindName(draft.entityType)}, {FROM[draft.aiSource ?? ""] ?? "drafted by a model"} on {new Date(draft.submittedAt).toLocaleDateString("en", { dateStyle: "medium" })}</p>
      <h2 className="mt-0.5 text-3xl">{name}</h2>
      {!draft.promotable && <p className="mt-2">The atlas has no table for this kind of record yet, so the draft can only be thrown away.</p>}
      <ul className="mt-5 border-t">
        {draft.fields.map(({ field, value, confidence, lowConfidence }) => {
          const made = decisions[field];
          const label = labelOf(field);
          const text = say(field, value);
          return (
            <li key={field} className="border-b py-4" data-testid={`field-${field}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="font-sans text-sm font-medium text-muted-foreground">{label}</h3>
                {confidence !== null && <p className={cn("text-sm", lowConfidence ? "font-medium text-highlight" : "text-muted-foreground")}>{lowConfidence ? `Doubtful: the model was ${Math.round(confidence * 100)}% sure` : `${Math.round(confidence * 100)}% sure`}</p>}
              </div>
              {made?.decision === "edit" ? (
                <Input aria-label={label} autoFocus value={made.value} onChange={(event) => setDecisions({ ...decisions, [field]: { decision: "edit", value: event.target.value } })} className="mt-2 h-11 md:text-base" />
              ) : (
                <p className={cn("mt-1 text-lg", made?.decision === "reject" && "text-muted-foreground line-through")}>{text || "Nothing"}</p>
              )}
              <fieldset className="mt-3 inline-flex overflow-hidden rounded-md border border-input">
                <legend className="sr-only">What to do with {label.toLowerCase()}</legend>
                {CHOICES.map((choice) => (
                  <label key={choice.value} className="cursor-pointer border-l first:border-l-0">
                    <input type="radio" name={`${draft.id} ${field}`} className="peer sr-only" checked={made?.decision === choice.value} onChange={() => setDecisions({ ...decisions, [field]: choice.value === "edit" ? { decision: "edit", value: text } : { decision: choice.value } })} />
                    <span className="block px-4 py-2 hover:bg-accent peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-ring">{choice.label}</span>
                  </label>
                ))}
              </fieldset>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={() => review.mutate("approved")} disabled={review.isPending || !draft.promotable || undecided > 0 || !reviewer} data-testid="approve-draft">Put it in the atlas</Button>
        <Button size="lg" variant="ghost" onClick={() => review.mutate("rejected")} disabled={review.isPending || !reviewer} data-testid="reject-draft">Throw the draft away</Button>
      </div>
      {missing.length > 0 && <p className="mt-3 text-muted-foreground" role="status">{missing.join(". ")}.</p>}
      {review.isError && <p role="alert" className="mt-3 text-destructive">That was not saved. {review.error.message}</p>}
    </section>
  );
}
