/**
 * How many languages are endangered, where, and which are nearest to being lost, with a form to report a change.
 * A report joins the review queue; nothing here writes to the corpus.
 */
import type { Language } from "@contracts/types";
import { LanguagePicker } from "@/components/shared/LanguagePicker";
import { languageName } from "@/lib/language-name";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Link } from "wouter";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { recordPath } from "@/lib/record";
import { apiRequest } from "@/lib/queryClient";

type PreservationCategory = "living" | "endangered" | "extinct" | "unknown";

interface VitalityBucket {
  key: string;
  label: string;
  category: PreservationCategory;
  count: number;
  share: number;
}
interface RegionPreservation {
  region: string;
  total: number;
  living: number;
  endangered: number;
  extinct: number;
  unknown: number;
  endangermentRate: number;
}
interface WatchlistEntry {
  id: string;
  name: string;
  region: string | null;
  vitalityKey: string;
  vitalityLabel: string;
  category: PreservationCategory;
  totalSpeakers: number | null;
}
interface PreservationMetrics {
  total: number;
  classified: number;
  byCategory: Record<PreservationCategory, number>;
  vitality: VitalityBucket[];
  endangermentRate: number;
  speakersAtRisk: number;
  regions: RegionPreservation[];
  watchlist: WatchlistEntry[];
  note: string;
}

/** Canonical vitality options for the field-update status picker (mirrors the server). */
const STATUS_OPTIONS = [
  "living",
  "revitalizing",
  "vulnerable",
  "endangered",
  "definitely endangered",
  "severely endangered",
  "critically endangered",
  "moribund",
  "dormant",
  "extinct",
];

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

const STATES = ["living", "endangered", "extinct"] as const;
/** What the share of endangered languages is a share of */
const SPOKEN = ["living", "endangered"] as const;
/** The nearer a language is to being lost, the stronger the color of its bar, on paper and on the dark page. */
const DEGREES = ["vulnerable", "endangered", "definitely endangered", "severely endangered", "critically endangered", "moribund"];
const shade = ({ label, category }: VitalityBucket) => {
  const degree = DEGREES.indexOf(label.toLowerCase());
  return degree < 0 ? STATE_COLOR[category] : `color-mix(in oklab, var(--highlight) ${40 + degree * 12}%, var(--card))`;
};
const SAID: Record<string, string> = { living: "Living, no risk recorded", endangered: "Endangered, degree not given" };
const STATE_NAME: Record<string, string> = { living: "with no risk recorded", endangered: "endangered", extinct: "extinct", unknown: "with no status recorded" };
const STATE_COLOR: Record<string, string> = {
  living: "color-mix(in oklab, var(--primary) 60%, var(--card))",
  endangered: "color-mix(in oklab, var(--highlight) 75%, var(--card))",
  extinct: "var(--viz-neutral)",
  unknown: "var(--muted)",
};

/** The regions Glottolog divides the world into. */
const WORLD_REGIONS = new Set(["Africa", "Australia", "Eurasia", "North America", "Papunesia", "South America"]);
const ABOUT: Record<string, string> = { Papunesia: "New Guinea and the Pacific islands" };

/** 72,134,197 speakers is a sum of estimates, so it is given to the nearest million. */
const approx = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e6)} million` : n.toLocaleString("en-US"));

export default function EndangeredLanguagesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery<PreservationMetrics>({
    queryKey: ["/api/languages/preservation"],
  });

  // ---- Field-research update form state ----
  const [form, setForm] = useState({
    languageId: "",
    languageName: "",
    researcherName: "",
    status: "",
    totalSpeakers: "",
    notes: "",
    sourceTitle: "",
    sourceUrl: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [all, setAll] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const formRef = useRef<HTMLDetailsElement>(null);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const { data: languages } = useQuery<Language[]>({ queryKey: ["/api/languages"], enabled: formOpen });
  const choices = useMemo(
    () => (languages ?? []).map(({ id, name }) => ({ id, name: languageName(id, name) })).sort((a, b) => a.name.localeCompare(b.name)),
    [languages],
  );

  function prefillFrom(entry: WatchlistEntry) {
    setForm((f) => ({ ...f, languageId: entry.id, languageName: entry.name, status: "" }));
    setFormOpen(true);
    formRef.current?.scrollIntoView({ block: "start" });
  }

  async function submitFieldUpdate() {
    if (!form.languageId.trim() || !form.researcherName.trim() || !form.sourceTitle.trim()) {
      toast({
        title: "Missing required fields",
        description: "A language, your name and a source are all needed.",
        variant: "destructive",
      });
      return;
    }
    if (!form.status.trim() && !form.totalSpeakers.trim()) {
      toast({
        title: "Nothing to update",
        description: "Provide a new status and/or a speaker count.",
        variant: "destructive",
      });
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        languageId: form.languageId.trim(),
        languageName: form.languageName.trim() || undefined,
        researcherName: form.researcherName.trim(),
        notes: form.notes.trim() || undefined,
        sources: [{ title: form.sourceTitle.trim(), url: form.sourceUrl.trim() || undefined }],
      };
      if (form.status.trim()) payload.status = form.status.trim();
      if (form.totalSpeakers.trim()) payload.totalSpeakers = Number(form.totalSpeakers);

      const res = await apiRequest("POST", "/api/languages/field-update", payload);
      const body = await res.json();
      toast({
        title: "Field update submitted",
        description: `Queued for review (contribution ${body.contribution?.id}) and logged to the changelog.`,
      });
      setForm((f) => ({ ...f, status: "", totalSpeakers: "", notes: "", sourceTitle: "", sourceUrl: "" }));
      void queryClient.invalidateQueries({ queryKey: ["/api/languages/preservation"] });
    } catch (error) {
      toast({
        title: "Could not submit update",
        description: error instanceof Error ? error.message : "Unexpected error.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  }

  // "Unknown" is said in words: as a bar it would dwarf every status that is recorded
  const recorded = data?.vitality.filter((v) => v.category !== "unknown") ?? [];
  const most = Math.max(1, ...recorded.map((v) => v.count));
  // The corpus also has regions as small as one state of Mexico: beside a continent they would not compare
  const regions = (data?.regions ?? [])
    .map((r) => ({ ...r, known: r.living + r.endangered }))
    .filter((r) => WORLD_REGIONS.has(r.region) && r.known > 0)
    .sort((x, y) => y.endangered - x.endangered);

  const widest = Math.max(1, ...regions.map(({ known }) => known));
  const counts = data && ([...STATES, "unknown"] as const).map((state) => ({ state, count: data.byCategory[state] }));

  return (
    <div className="page space-y-10" data-testid="endangered-languages-page">
      <header>
        <h1 className="text-3xl font-semibold sm:text-4xl">Languages at risk</h1>
        {data && (
          <p className="mt-3 max-w-[65ch] text-lg text-muted-foreground">
            <strong className="font-semibold text-foreground">{pct(data.endangermentRate)}</strong>{" "}
            <span>
              of the {(data.byCategory.living + data.byCategory.endangered).toLocaleString("en-US")} spoken languages with a
              recorded status are endangered. For most of the {data.total.toLocaleString("en-US")} languages here, the atlas has no status yet, so the true share may differ.
            </span>
          </p>
        )}
        {isLoading && (
          <p className="mt-3 flex items-center gap-2 text-muted-foreground" role="status" data-testid="preservation-loading">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Counting the languages…
          </p>
        )}
        {isError && (
          <p className="mt-3 text-muted-foreground" role="alert">
            The figures could not be loaded.{" "}
            <button type="button" className="font-medium text-primary underline underline-offset-4" onClick={() => void refetch()}>
              Try again
            </button>
          </p>
        )}
      </header>

      {data && (
        <>
          <section aria-labelledby="known">
            <h2 id="known" className="text-xl font-semibold">How much is known</h2>
            <div className="mt-4 flex h-8 gap-0.5" aria-hidden="true">
              {counts!.map(({ state, count }) => <span key={state} className={`h-full first:rounded-l last:rounded-r ${state === "unknown" ? "border" : ""}`} style={{ flex: count, background: STATE_COLOR[state] }} />)}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {counts!.map(({ state, count }) => (
                <li key={state} className="flex items-center gap-1.5">
                  <span className={`h-3 w-3 rounded-sm ${state === "unknown" ? "border" : ""}`} style={{ background: STATE_COLOR[state] }} aria-hidden="true" />
                  <strong className="font-semibold tabular-nums">{count.toLocaleString("en-US")}</strong> {STATE_NAME[state]}
                </li>
              ))}
            </ul>
          </section>

          <section data-testid="preservation-summary">
            <h2 className="text-xl font-semibold">How close they are to being lost</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Languages by recorded status. The stronger the color, the nearer to being lost. About {approx(data.speakersAtRisk)} people speak an endangered one.
            </p>
            <dl className="mt-4 space-y-2">
              {recorded.map((v) => (
                <div key={v.key} className="grid grid-cols-[10rem_1fr] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr]" data-testid={`vitality-${v.key}`}>
                  <dt>{SAID[v.label.toLowerCase()] ?? v.label}</dt>
                  <dd className="flex items-center gap-2 tabular-nums">
                    <span className="h-5 rounded-r" style={{ width: `calc(${(v.count / most) * 100}% - ${(v.count / most) * 3}rem)`, background: shade(v) }} />
                    {v.count.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h2 className="text-xl font-semibold">Where they are</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Spoken languages with a recorded status, by part of the world. The longer the bar, the more of them there are.
              {" "}{(data.byCategory.living + data.byCategory.endangered - regions.reduce((sum, { known }) => sum + known, 0)).toLocaleString("en-US")} more name a smaller region or none, and are left out.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" aria-label="Key">
              {SPOKEN.map((state) => (
                <li key={state} className="flex items-center gap-1.5 first-letter:uppercase">
                  <span className="h-3 w-3 rounded-sm" style={{ background: STATE_COLOR[state] }} aria-hidden="true" />
                  <span className="first-letter:uppercase">{state === "living" ? "No risk recorded" : "Endangered"}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-4 space-y-3">
              {regions.map((r) => (
                <li key={r.region} className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[12rem_1fr_11rem] sm:items-center" data-testid={`region-${r.region}`}>
                  <span><span className="font-medium">{r.region}</span>{ABOUT[r.region] && <span className="block text-xs text-muted-foreground">{ABOUT[r.region]}</span>}</span>
                  <span className="flex h-5 gap-0.5" style={{ width: `${(r.known / widest) * 100}%` }} aria-hidden="true">
                    {SPOKEN.map((state) => r[state] > 0 && (
                      <span key={state} className="h-full first:rounded-l last:rounded-r" style={{ flex: r[state], background: STATE_COLOR[state] }} />
                    ))}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {r.endangered} of {r.known} endangered
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold">Closest to being lost</h2>
            {data.watchlist.length === 0 && <p className="mt-1 text-sm text-muted-foreground">No endangered languages are recorded.</p>}
            <ul className="mt-3 divide-y border-y">
              {data.watchlist.slice(0, all ? undefined : 8).map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 py-2.5 text-sm" data-testid={`watchlist-${w.id}`}>
                  <div className="min-w-0">
                    <Link href={recordPath("language", w.id)} className="text-base font-medium underline-offset-4 hover:underline">{w.name}</Link>
                    <p className="text-muted-foreground">
                      {[w.vitalityLabel, w.totalSpeakers !== null && `${w.totalSpeakers.toLocaleString("en-US")} speakers`, w.region].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" className="min-h-11 shrink-0" onClick={() => prefillFrom(w)} data-testid={`select-${w.id}`}>
                    Report news<span className="sr-only"> of {w.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
            {!all && data.watchlist.length > 8 && (
              <Button variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => setAll(true)}>
                Show all {data.watchlist.length}
              </Button>
            )}
          </section>
        </>
      )}

      {/* Field-research update form */}
      <details ref={formRef} open={formOpen} onToggle={(e) => setFormOpen(e.currentTarget.open)} className="scroll-mt-20 rounded-lg border bg-card p-4 sm:p-6" data-testid="field-update-form">
        <summary className="cursor-pointer font-serif text-xl font-semibold">Report news of a language</summary>
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            A new survey, or a speaker count that has changed? Someone reviews every report, and its source, before anything changes.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Language *">
              <LanguagePicker label="Language" languages={choices} fallback={form.languageName || undefined} value={form.languageId} onChange={(id) => setForm((f) => ({ ...f, languageId: id, languageName: choices.find((each) => each.id === id)?.name ?? "" }))} />
            </Field>
            <Field label="Your name *">
              <Input
                value={form.researcherName}
                onChange={(e) => set("researcherName", e.target.value)}
                placeholder="To credit you"
                data-testid="input-researcherName"
              />
            </Field>
            <Field label="New status">
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.status}
                onChange={(e) => set("status", e.target.value)}
                data-testid="select-status"
              >
                <option value="">Still the same</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="How many speak it">
              <Input
                type="number"
                min={0}
                value={form.totalSpeakers}
                onChange={(e) => set("totalSpeakers", e.target.value)}
                placeholder="e.g. 900"
                data-testid="input-totalSpeakers"
              />
            </Field>
            <Field label="Your source *">
              <Input
                value={form.sourceTitle}
                onChange={(e) => set("sourceTitle", e.target.value)}
                placeholder="2026 field survey"
                data-testid="input-sourceTitle"
              />
            </Field>
            <Field label="Its web address">
              <Input
                value={form.sourceUrl}
                onChange={(e) => set("sourceUrl", e.target.value)}
                placeholder="https://…"
                data-testid="input-sourceUrl"
              />
            </Field>
          </div>
          <Field label="Notes">
            <Textarea
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="How you know, and what is still unsure"
              data-testid="input-notes"
            />
          </Field>
          <Button onClick={submitFieldUpdate} disabled={submitting} data-testid="submit-field-update">
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Send for review
          </Button>
        </div>
      </details>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
