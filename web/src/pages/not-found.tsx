import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { LandShape, RouteThumbnail } from "@/components/stories/RouteThumbnail";
import { openSearch } from "@/components/SiteSearch";
import { Button } from "@/components/ui/button";

type Story = { id: string; title: string; steps: { mapCenter: [number, number] | null }[] };

export default function NotFound() {
  const { data } = useQuery<{ narratives: Story[] }>({ queryKey: ["/api/narratives"] });
  return (
    <div className="page space-y-5">
      <h1 className="text-4xl">There is no page here</h1>
      <p className="max-w-xl text-lg text-muted-foreground">The address may be mistyped, or the page may have moved. These are good places to start again.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild><Link href="/">Open the atlas</Link></Button>
        <Button variant="outline" onClick={openSearch}>Search</Button>
        <Button asChild variant="outline"><Link href="/stories">Read a story</Link></Button>
        <Button asChild variant="outline"><Link href="/?panel=discover">Browse cultures</Link></Button>
      </div>
      {data && (
        <section className="pt-8">
          <LandShape />
          <h2 className="text-2xl">While you are here</h2>
          <ul className="mt-4 grid gap-6 sm:grid-cols-3">
            {data.narratives.slice(0, 3).map(({ id, title, steps }) => (
              <li key={id}>
                <Link href={`/stories/${id}`} className="group block overflow-hidden rounded-lg border bg-card hover:shadow-lg">
                  <RouteThumbnail stops={steps.flatMap(({ mapCenter }) => (mapCenter ? [mapCenter] : []))} />
                  <h3 className="p-4 text-lg group-hover:text-primary">{title}</h3>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
