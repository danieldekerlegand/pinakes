import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Choice } from "@/components/quiz/Choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordPath } from "@/lib/record";
import { kindName } from "@/lib/search-facets";
import { NEW_KINDS, type Contribution } from "./types";

const STATES = [{ value: "pending", label: "Waiting" }, { value: "approved", label: "Accepted" }, { value: "rejected", label: "Turned down" }];
const NONE: Record<string, string> = { pending: "Nothing is waiting to be checked.", approved: "Nothing has been accepted yet.", rejected: "Nothing has been turned down." };
const DONE: Record<string, string> = { edit: "Correction", flag: "Report", add: "New record" };
const text = (value: unknown) => (typeof value === "string" ? value : "");

export function ReviewList() {
  const [status, setStatus] = useState("pending");
  const [reviewer, setReviewer] = useState("");
  const { data, isPending, isError, refetch } = useQuery<{ contributions: Contribution[] }>({ queryKey: ["/api/contributions", { status }] });
  return (
    <div>
      <p className="max-w-[60ch] text-lg text-muted-foreground">Check each against its source. Three people who agree settle it, or one who looks after the subject. What is accepted is logged for an editor to enter; the atlas does not change by itself.</p>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <Choice title="Show" options={STATES} value={status} onChange={setStatus} />
        <label className="font-medium">Your name<Input value={reviewer} onChange={(event) => setReviewer(event.target.value)} placeholder="Needed to agree with one" className="mt-1.5 h-11 w-64 font-normal md:text-base" /></label>
      </div>
      {isError ? (
        <div className="mt-8 space-y-3"><p>The list could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      ) : isPending ? (
        <div className="mt-8 h-40 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the list" />
      ) : data.contributions.length === 0 ? (
        <p className="mt-10 text-lg text-muted-foreground">{NONE[status]}</p>
      ) : (
        <ul className="mt-8 border-t">{data.contributions.map((each) => <Submitted key={each.id} contribution={each} reviewer={reviewer.trim()} />)}</ul>
      )}
      <p className="mt-6 text-sm"><a href="/api/contributions/export" download="contributions.csv" className="text-primary hover:underline">Download all of them as a table (CSV)</a></p>
    </div>
  );
}

function Submitted({ contribution, reviewer }: { contribution: Contribution; reviewer: string }) {
  const { id, action, entityType, entityId, entityData, status, submittedAt, sources, confidence, contributorName, fieldName, currentValue, suggestedValue, confirmations = [], reviewNote } = contribution;
  const queryClient = useQueryClient();
  const act = useMutation({
    mutationFn: async ({ path, method, body }: { path: string; method: string; body: object }) => {
      const res = await fetch(`/api/contributions/${id}/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "That could not be saved.");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/contributions"] }),
  });
  const decide = (decision: string) => act.mutate({ path: "review", method: "PATCH", body: { decision } });
  const name = text(entityData.name) || entityId || "Unnamed";
  const kind = NEW_KINDS[entityType]?.label.replace(/^An? /, "") ?? kindName(entityType).toLowerCase();
  return (
    <li className="border-b py-5">
      <p className="text-sm text-muted-foreground">{DONE[action]}, {kind}, {new Date(submittedAt).toLocaleDateString("en", { dateStyle: "medium" })}{contributorName && `, from ${contributorName}`}</p>
      <h3 className="mt-0.5 text-xl">{action !== "add" && entityId ? <Link href={recordPath(entityType, entityId)} className="text-primary hover:underline">{name}</Link> : name}</h3>
      {fieldName && (
        <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted-foreground">{fieldName} now</dt><dd>{currentValue || "Nothing"}</dd>
          <dt className="text-muted-foreground">Should be</dt><dd className="font-medium">{suggestedValue}</dd>
        </dl>
      )}
      {action === "add" && text(entityData.region) && <p className="mt-1">{text(entityData.region)}</p>}
      {(text(entityData.description) || text(entityData.issue)) && <p className="mt-1">{text(entityData.description) || text(entityData.issue)}</p>}
      <p className="mt-2 text-muted-foreground">
        {sources.length > 0 ? <>According to {sources.map(({ title, url }, i) => <span key={i}>{i > 0 && ", "}{url && /^https?:/.test(url) ? <a href={url} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-2">{title}</a> : title}</span>)}. </> : "No source given. "}
        {confidence}% sure.{confirmations.length > 0 && ` ${confirmations.map((each) => each.reviewer).join(", ")} agreed.`}
      </p>
      {reviewNote && <p className="mt-2 border-l-2 pl-3">{reviewNote}</p>}
      {status === "pending" && (entityData.aiGenerated === true ? (
        <p className="mt-3">Drafted by a model. <Link href="/ai-review" className="text-primary underline underline-offset-2">Review it field by field</Link></p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={act.isPending || !reviewer} onClick={() => act.mutate({ path: "confirm", method: "POST", body: { reviewer } })}>I agree</Button>
          <Button variant="outline" disabled={act.isPending} onClick={() => decide("approved")}>Accept it</Button>
          <Button variant="ghost" disabled={act.isPending} onClick={() => decide("rejected")}>Turn it down</Button>
        </div>
      ))}
      {act.isError && <p role="alert" className="mt-2 text-destructive">{act.error.message}</p>}
    </li>
  );
}
