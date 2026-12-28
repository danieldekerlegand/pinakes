import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { ArrowLeft, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { Link, useLocation, useRoute, useSearch } from "wouter";
import { LandShape, RouteThumbnail } from "@/components/stories/RouteThumbnail";
import { Button } from "@/components/ui/button";
import { formatYear } from "@/lib/data-explorer/format-year";
import { languageName } from "@/lib/language-name";
import { recordPath } from "@/lib/record";
import { cn } from "@/lib/utils";
import { useCountryAt } from "@/hooks/use-country-at";

const StoryMap = lazy(() => import("@/components/stories/StoryMap"));
const STEP_SECONDS = 12;

export interface StoryStep {
  text: string;
  /** Latitude, longitude */
  mapCenter: [number, number] | null;
  mapZoom: number;
  timePoint: number;
  /** Language ids */
  highlightedEntities: string[];
}
interface Story {
  id: string;
  title: string;
  description: string;
  steps: StoryStep[];
}

const when = ({ steps }: Story) => {
  const years = steps.map(({ timePoint }) => timePoint);
  return `${formatYear(Math.min(...years))} to ${formatYear(Math.max(...years))}`;
};

function Message({ children, busy }: { children: React.ReactNode; busy?: boolean }) {
  return <div className={cn("page text-muted-foreground", busy && "animate-pulse")} role={busy ? "status" : "alert"}>{children}</div>;
}

function StoryList() {
  const { data, error, refetch } = useQuery<{ narratives: Story[] }>({ queryKey: ["/api/narratives"] });
  if (error) return <LoadFailed page what="The stories" retry={refetch} className="mt-10" />;
  if (!data) return <Message busy>Loading the stories…</Message>;
  return (
    <div className="page">
      <LandShape />
      <h1 className="text-4xl">Stories</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">How words, scripts and peoples moved, told place by place on the map.</p>
      {data.narratives.length === 0 && <p className="mt-8">There are no stories yet.</p>}
      <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {data.narratives.map((story, i) => (
          <li key={story.id} className={cn("flex", i === 0 && "sm:col-span-2")}>
            <Link href={`/stories/${story.id}`} className={cn("group flex w-full flex-col overflow-hidden rounded-lg border bg-card transition-shadow hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring", i === 0 && "sm:flex-row")}>
              <RouteThumbnail stops={story.steps.flatMap(({ mapCenter }) => (mapCenter ? [mapCenter] : []))} shape={i === 0 ? 0.8 : undefined} className={i === 0 ? "sm:h-full sm:min-h-72 sm:w-3/5" : undefined} />
              <div className="flex flex-1 flex-col p-5">
                <h2 className={cn("group-hover:text-primary", i === 0 ? "text-3xl" : "text-xl")}>{story.title}</h2>
                <p className="mt-2 flex-1 text-sm text-muted-foreground">{story.description}</p>
                <p className="mt-4 text-sm text-highlight">{when(story)}</p>
                {i === 0 && <p className="mt-3 font-medium text-primary">Start the journey, {story.steps.length} stops</p>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StoryPlayer({ id }: { id: string }) {
  const { data: story, error, refetch } = useQuery<Story>({ queryKey: ["/api/narratives", id] });
  const [, navigate] = useLocation();
  const asked = Number(new URLSearchParams(useSearch()).get("step")) || 1;
  const [playing, setPlaying] = useState(false);
  const here = story?.steps[Math.max(0, Math.min(story.steps.length, Math.trunc(asked)) - 1)];
  // A step seen from far off is about more than the country in its middle
  const country = useCountryAt(here && here.mapZoom >= 5 ? here.mapCenter : null);
  const last = (story?.steps.length ?? 1) - 1;
  const current = Math.max(0, Math.min(last, Math.trunc(asked) - 1));
  // Each step has an address, so Back goes one step back and a link opens where it was copied
  const go = (i: number) => navigate(`/stories/${id}${i > 0 ? `?step=${i + 1}` : ""}`);

  useEffect(() => {
    if (story) document.title = `${story.title} | Pinakes`;
  }, [story]);

  useEffect(() => {
    if (!playing) return;
    if (current >= last) return setPlaying(false);
    const next = window.setTimeout(() => go(current + 1), STEP_SECONDS * 1000);
    return () => window.clearTimeout(next);
  }, [playing, current, last]);

  if (error && !error.message.startsWith("404")) return <LoadFailed page what="The story" retry={refetch} className="mt-10" />;
  if (error) return <Message><h1 className="text-3xl text-foreground">There is no such story</h1><Link href="/stories" className="mt-3 inline-block text-primary underline">See all stories</Link></Message>;
  if (!story) return <Message busy>Loading the story…</Message>;
  if (story.steps.length === 0) return <Message><h1 className="text-3xl text-foreground">{story.title}</h1><p className="mt-3">Nothing of this story is on record yet.</p><Link href="/stories" className="mt-3 inline-block text-primary underline">See all stories</Link></Message>;
  const step = story.steps[current];
  const choose = (i: number) => {
    setPlaying(false);
    if (i >= 0 && i <= last && i !== current) go(i);
  };

  return (
    <article
      className="flex min-h-[calc(100dvh-3.0625rem)] flex-col lg:h-[calc(100dvh-3.0625rem)] lg:flex-row"
      onKeyDown={(event) => {
        const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (way && !(event.target as Element).closest(".leaflet-container")) choose(current + way);
      }}
    >
      <div className="h-[34dvh] shrink-0 lg:h-auto lg:min-w-0 lg:flex-1">
        <Suspense fallback={<div className="h-full animate-pulse bg-muted" />}>
          <StoryMap steps={story.steps} current={current} onChoose={choose} />
        </Suspense>
      </div>
      <div className="flex flex-1 flex-col border-t bg-card p-5 sm:p-8 lg:max-w-md lg:flex-none lg:overflow-y-auto lg:border-l lg:border-t-0">
        <Link href="/stories" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All stories</Link>
        <h1 className="mt-3 text-2xl sm:text-3xl">{story.title}</h1>

        <ol className="mt-5 flex" aria-label="Steps">
          {story.steps.map(({ timePoint }, i) => (
            <li key={i} className="flex-1">
              <button type="button" onClick={() => choose(i)} aria-current={i === current ? "step" : undefined} aria-label={`Step ${i + 1}, ${formatYear(timePoint)}`} title={formatYear(timePoint)} className="group w-full py-3 pr-1">
                <span className={cn("block h-1.5 rounded-full", i <= current ? "bg-highlight" : "bg-input group-hover:bg-muted-foreground")} />
              </button>
            </li>
          ))}
        </ol>

        <div className="flex-1" aria-live="polite">
          <p className="mt-2 font-serif text-3xl font-semibold text-highlight">{formatYear(step.timePoint)}</p>
          {country && <p className="mt-1 text-muted-foreground">In what is now {country}</p>}
          <p className="mt-4 text-lg leading-relaxed">{step.text}</p>
          {step.highlightedEntities.length > 0 && (
            <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
              <span className="text-muted-foreground">Languages</span>
              {step.highlightedEntities.map((code) => <LanguageLink key={code} code={code} />)}
            </p>
          )}
          <p className="mt-6 text-sm text-muted-foreground">The dotted line joins the steps in order. It is not an exact route.</p>
        </div>

        <div className="sticky bottom-0 -mx-5 -mb-5 mt-8 border-t bg-card px-5 py-3 sm:-mx-8 sm:-mb-8 sm:px-8">
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => choose(current - 1)} disabled={current === 0} aria-label="Previous step"><ChevronLeft className="h-4 w-4" /></Button>
          <Button onClick={() => choose(current === last ? 0 : current + 1)} className="flex-1">{current === last ? "Start again" : "Next"}{current < last && <ChevronRight className="ml-1 h-4 w-4" />}</Button>
          <Button variant="outline" onClick={() => setPlaying(!playing)} disabled={current === last} aria-label={playing ? "Pause" : "Play the story by itself"}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>
        </div>
        <p className="mt-1 text-center text-xs text-muted-foreground">Step {current + 1} of {story.steps.length}</p>
        </div>
      </div>
    </article>
  );
}

/** The language's page where the corpus has one, else its name alone. */
function LanguageLink({ code }: { code: string }) {
  const { data } = useQuery<{ name: string }>({ queryKey: ["/api/record", "language", code], retry: false, staleTime: Infinity });
  return data ? <Link href={recordPath("language", code)} className="text-primary underline">{data.name}</Link> : <span>{languageName(code)}</span>;
}

export default function StoriesPage() {
  const [, params] = useRoute("/stories/:id");
  return params ? <StoryPlayer key={params.id} id={params.id} /> : <StoryList />;
}
