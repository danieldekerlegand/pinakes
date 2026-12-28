import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';

type Dataset = { category: string; name: string; count: number; file: string; coverage?: { coordinates: number; temporal: number; writingSystem: number } };

/** Where each set of records can be seen, and what a reader would call it. */
const SETS: Record<string, { name?: string; href: string }> = {
  'families.tsv': { href: '/?view=tree' },
  'languages.tsv': { href: '/' },
  'words-base.tsv': { name: 'Word meanings', href: '/?panel=comparison' },
  'words.tsv': { name: 'Words', href: '/?panel=comparison' },
  'etymology-relations.tsv': { name: 'Word origins', href: '/?panel=word-etymology' },
  'sample-texts.tsv': { href: '/?panel=text-analyzer' },
  'phonological-inventories.tsv': { name: 'Sound systems', href: '/?panel=phonology' },
  'grammar-features.tsv': { name: 'Grammars', href: '/?panel=grammar' },
  'writing-systems.tsv': { href: '/?panel=writing' },
  'verb-paradigms.tsv': { name: 'Verb tables', href: '/?panel=verbs' },
  'language-contacts.tsv': { name: 'Contacts between languages', href: '/?panel=explore&ds=language-contacts' },
  'sound-changes.tsv': { href: '/?panel=explore&ds=sound-changes' },
  'art-traditions.tsv': { href: '/?panel=explore&ds=art-traditions' },
  'literary-traditions.tsv': { href: '/?panel=explore&ds=literary-traditions' },
  'religions.tsv': { href: '/?panel=explore&ds=religions' },
  'deities.tsv': { href: '/?panel=explore&ds=deities' },
  'myth-motifs.tsv': { name: 'Themes of myth', href: '/?panel=explore&ds=myth-motifs' },
  'archaeological-cultures.tsv': { href: '/?panel=explore&ds=archaeological-cultures' },
  'battles.tsv': { href: '/?panel=explore&ds=battles' },
  'trade-goods.tsv': { href: '/?panel=explore&ds=trade-goods' },
  'civilizations.tsv': { href: '/civilization-timeline' },
  'narratives.tsv': { name: 'Stories', href: '/stories' },
  'cultural-lineages.tsv': { name: 'Lines of cultural descent', href: '/?panel=explore&ds=cultural-lineages' },
};
const NAMES: Record<string, string> = {
  'urheimat-hypotheses.tsv': 'Proposed homelands',
  'civilization-boundaries.tsv': 'Borders of civilizations',
  'cuisine-items.tsv': 'Dishes',
  'foodway-events.tsv': 'Events in the history of food',
  'language-range-polygons.tsv': 'Areas where languages are spoken',
};
/** The service lists some files under two headings, and splits culture into four. */
const HEADING: Record<string, string> = { Linguistics: 'Languages', Genetics: 'People and society', Social: 'People and society', Mythology: 'Religion and myth', Religion: 'Religion and myth', Culture: 'Arts', Food: 'Food', History: 'History' };

const n = (count: number) => count.toLocaleString('en');

/** What the atlas holds, how much of it, and how complete the record of languages is. */
export default function DataOverview() {
  const { data, error, refetch } = useQuery<{ datasets: Dataset[] }>({ queryKey: ['/api/data/stats'] });
  if (error) {
    return (
      <div className="space-y-4 p-6" role="alert">
        <p>The counts could not be loaded.</p>
        <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }
  if (!data) return <div className="m-6 h-96 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the counts" />;

  // The outlines of language areas are held in two files, the second drawn from the first
  const sets = [...new Map(data.datasets.map((set) => [set.file, set])).values()].filter(({ file, count }) => count > 0 && file !== 'language-ranges.tsv');
  const groups = [...Map.groupBy(sets, ({ category, file }) => (file === 'language-range-polygons.tsv' ? 'Languages' : HEADING[category] ?? category))];
  const total = sets.reduce((sum, { count }) => sum + count, 0);
  const languages = sets.find(({ file }) => file === 'languages.tsv');

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="page" data-testid="data-overview">
        <h1 className="text-3xl sm:text-4xl">What the atlas holds</h1>
        <p className="mt-2 max-w-[65ch] text-muted-foreground">
          {n(total)} records in {sets.length} sets. The page of each record gives its source and how it may be used. A set in plain text has no page of its own yet.
        </p>

        {languages?.coverage && (
          <section className="mt-8 rounded-lg border bg-card p-5">
            <h2 className="text-xl">How much is known of {n(languages.count)} languages</h2>
            <dl className="mt-4 grid gap-6 sm:grid-cols-3">
              {([['Have a place on the map', languages.coverage.coordinates], ['Have a known start or end', languages.coverage.temporal], ['Have a writing system on record', languages.coverage.writingSystem]] as const).map(([label, count]) => (
                <div key={label}>
                  <dd className="font-serif text-3xl tabular-nums">{n(count)} <span className="font-sans text-base text-muted-foreground">{Math.round((count / languages.count) * 100)}%</span></dd>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <div className="mt-2 h-2 rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${(count / languages.count) * 100}%` }} /></div>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">A view that needs dates, such as the timeline, shows only the languages that have them.</p>
          </section>
        )}

        <div className="mt-8 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {groups.map(([heading, these]) => (
            <section key={heading}>
              <h2 className="border-b pb-2 text-xl">{heading}</h2>
              <ul>
                {these.sort((x, y) => y.count - x.count).map(({ file, name, count }) => {
                  const label = SETS[file]?.name ?? NAMES[file] ?? name.charAt(0) + name.slice(1).toLowerCase();
                  return (
                    <li key={file} className="flex min-h-11 items-center justify-between gap-4 border-b">
                      {SETS[file] ? <Link href={SETS[file].href} className="py-2.5 text-primary underline-offset-4 hover:underline">{label}</Link> : <span>{label}</span>}
                      <span className="tabular-nums text-muted-foreground">{n(count)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
