import { Link } from "wouter";
import { openSearch } from "@/components/SiteSearch";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-16">
      <h1 className="text-4xl">There is no page here</h1>
      <p className="max-w-xl text-lg text-muted-foreground">The address may be mistyped, or the page may have moved. These are good places to start again.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild><Link href="/">Open the atlas</Link></Button>
        <Button variant="outline" onClick={openSearch}>Search</Button>
        <Button asChild variant="outline"><Link href="/stories">Read a story</Link></Button>
        <Button asChild variant="outline"><Link href="/?view=explorer">Browse cultures</Link></Button>
      </div>
    </div>
  );
}
