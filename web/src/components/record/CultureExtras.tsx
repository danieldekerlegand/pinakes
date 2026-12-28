import { useQuery } from "@tanstack/react-query";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { formatYear } from "@/lib/data-explorer/format-year";
import { yearsOf } from "@/lib/record";

type Event = { id: string; year: number; title: string; description: string; sources: string[] };
type Structure = { id: string; name: string; description: string; keyRoles: string[]; timePeriodStart: string; timePeriodEnd: string; sources: string };
type City = { id: string; description: string; streetPattern: string; sources: string };

/** What a culture went through, who had which part in it, and what its towns were like. */
export function CultureExtras({ id }: { id: string }) {
  const events = useQuery<{ events: Event[] }>({ queryKey: ["/api/culture-profiles", id, "evolution-events"] });
  const society = useQuery<{ structures: Structure[] }>({ queryKey: ["/api/culture-profiles", id, "social-structures"] });
  const cities = useQuery<{ layouts: City[] }>({ queryKey: [`/api/city-layouts?culture_profile_id=${encodeURIComponent(id)}`] });
  const happened = [...(events.data?.events ?? [])].sort((a, b) => a.year - b.year);
  const parts = society.data?.structures ?? [];
  const towns = cities.data?.layouts ?? [];
  return (
    <>
      {events.error ? <LoadFailed what="What happened" retry={events.refetch} /> : happened.length > 0 && (
        <section aria-labelledby="events">
          <h2 id="events" className="text-2xl">What happened</h2>
          <ol className="mt-4 space-y-5">
            {happened.map((event) => (
              <li key={event.id} className="grid gap-1 border-l-2 border-highlight pl-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
                <span className="text-highlight">{formatYear(event.year)}</span>
                <div>
                  <h3 className="text-base">{event.title}</h3>
                  <p className="mt-1">{event.description}</p>
                  {event.sources.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{event.sources.join("; ")}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      {society.error ? <LoadFailed what="How it was ordered" retry={society.refetch} /> : parts.length > 0 && (
        <section aria-labelledby="society">
          <h2 id="society" className="text-2xl">Who did what</h2>
          <ul className="mt-4 space-y-6">
            {parts.map((part) => (
              <li key={part.id}>
                <h3 className="text-lg">{part.name}</h3>
                <p className="text-sm text-muted-foreground">{yearsOf({ start: Number(part.timePeriodStart) || null, end: Number(part.timePeriodEnd) || null })}</p>
                <p className="mt-1">{part.description}</p>
                {part.keyRoles.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{part.keyRoles.join(", ")}</p>}
                {part.sources && <p className="mt-1 text-xs text-muted-foreground">{part.sources}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {cities.error ? <LoadFailed what="Its towns" retry={cities.refetch} /> : towns.length > 0 && (
        <section aria-labelledby="towns">
          <h2 id="towns" className="text-2xl">What its towns were like</h2>
          {towns.map((town) => (
            <div key={town.id} className="mt-4">
              <p>{town.description}</p>
              {town.streetPattern && <p className="mt-1 text-sm text-muted-foreground">Streets: {town.streetPattern}</p>}
              {town.sources && <p className="mt-1 text-xs text-muted-foreground">{town.sources}</p>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
