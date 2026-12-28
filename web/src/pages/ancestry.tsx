import { NamesMissing } from '@/components/shared/NamesMissing';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { Link } from 'wouter';
import { LanguagePicker } from '@/components/shared/LanguagePicker';
import { Button } from '@/components/ui/button';
import { inferHaplogroups, parseDnaFile, type InferredHaplogroup } from '@/lib/dna';
import { languageName } from '@/lib/language-name';
import { formatYear } from '@/lib/data-explorer/format-year';
import { recordPath } from '@/lib/record';
import type { Language, LanguageFamilyWithChildren } from '@contracts/types';
import type { CivilizationFeature } from '@/lib/visualization/geospatial-types';

const AreasMap = lazy(() => import('@/components/shared/AreasMap'));

type Line = { id: string; name: string; geographicOrigin: string | null; timeOrigin: number | null };
type Answer = {
  matchedHaplogroups: Line[];
  spoke: { familyId: string; familyName: string; sampleLanguages: string[] }[];
  livedAmong: { civilizationId: string; name: string }[];
  ate: { cuisineId: string; name: string; region: string }[];
  divergences: { haplogroupName: string; languageFamilyName: string; annotation: string }[];
  caveats: string[];
};
type Reading = { file: string; snps: number; found: InferredHaplogroup | null; problem?: string };

const FORMATS: Record<string, string> = { '23andme': '23andMe', ancestrydna: 'AncestryDNA' };
/** Said of a file that nothing can be told from, whoever it is of. */
const NO_Y = 'No Y-chromosome data was found in this file. Only that line can be followed here, and many people have no Y chromosome.';

const yearsAgo = (year: number) => {
  const ago = new Date().getFullYear() - year;
  return `about ${(ago >= 10_000 ? Math.round(ago / 1000) * 1000 : Math.round(ago / 100) * 100).toLocaleString('en')} years ago`;
};

/** Read here in the browser: the file is never sent, and only the name of the line found in it is looked up. */
async function read(file: File): Promise<Reading> {
  const parsed = parseDnaFile(await file.text());
  const { hasYData, yHaplogroup } = inferHaplogroups(parsed);
  const problem = !hasYData ? NO_Y : !yHaplogroup ? 'The Y-chromosome markers in this file are not ones that the atlas knows.' : undefined;
  return { file: `${file.name}${FORMATS[parsed.format] ? `, from ${FORMATS[parsed.format]}` : ''}`, snps: parsed.counts.total, found: yHaplogroup, problem };
}

/** One father-to-son line and what it is found with, for any line on record or for the one in a reader's own file. */
export default function AncestryPage() {
  const [chosen, setChosen] = useState('r1b');
  const [reading, setReading] = useState<Reading | null>(null);
  const { data: lines } = useQuery<{ haplogroups: Line[] }>({ queryKey: ['/api/haplogroups'] });
  const { data, error, refetch } = useQuery<Answer>({
    queryKey: ['/api/ancestry/map', chosen],
    queryFn: async () => {
      const response = await fetch('/api/ancestry/map', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ haplogroupIds: [chosen] }) });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
  });

  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      const now = await read(file);
      setReading(now);
      if (now.found) setChosen(now.found.haplogroupId);
    } catch {
      setReading({ file: file.name, snps: 0, found: null, problem: 'This file could not be read. It should be the raw data that 23andMe or AncestryDNA lets you download, unzipped.' });
    }
  };
  const { data: lands } = useQuery<{ features: CivilizationFeature[] }>({ queryKey: ['/api/map/civilizations'], staleTime: Infinity });
  const among = useMemo(() => {
    const ids = new Set(data?.livedAmong.map(({ civilizationId }) => civilizationId));
    return new Map((lands?.features ?? []).filter(({ properties }) => ids.has(properties.civilizationId)).map((land) => [land.properties.civilizationId, land]));
  }, [data, lands]);
  const areas = useMemo(() => [...among.values()].filter(({ geometry }) => geometry).map(({ geometry, properties }) => ({ id: properties.civilizationId, name: properties.name, geometry })), [among]);
  // Where the languages it is found with are spoken: the line itself has no place on record but a name
  const { data: languages } = useQuery<Language[]>({ queryKey: ['/api/languages'], staleTime: Infinity });
  const { data: tree } = useQuery<LanguageFamilyWithChildren[]>({ queryKey: ['/api/language-families/tree'], staleTime: Infinity });
  const dots = useMemo(() => {
    // By name: a family can be on record twice, with its languages under the other of the two
    const spoke = new Set(data?.spoke.map(({ familyName }) => familyName));
    const within = new Set<string>();
    const walk = (family: LanguageFamilyWithChildren, inside: boolean) => {
      // Creoles grew far from the line, among people who mostly are not of it
      if (/creole|pidgin/i.test(family.name)) return;
      const here = inside || spoke.has(family.name);
      if (here) within.add(family.id);
      for (const child of family.children ?? []) walk(child, here);
    };
    for (const family of tree ?? []) walk(family, false);
    return (languages ?? []).flatMap(({ id, name, familyId, coordinates }) => (familyId && within.has(familyId) && coordinates ? [{ id, name, at: [coordinates.lat, coordinates.lng] as [number, number] }] : []));
  }, [data, tree, languages]);
  const line = data?.matchedHaplogroups[0];
  const years = (id: string) => {
    const { start, end } = among.get(id)?.properties.timePeriod ?? { start: null, end: null };
    return start === null ? null : `${formatYear(start)} to ${end === null ? 'today' : formatYear(end)}`;
  };
  const own = reading?.found?.haplogroupId === chosen ? reading.found : null;
  const nothing = data && data.spoke.length + data.livedAmong.length + data.ate.length === 0;

  return (
    <div className="page" data-testid="ancestry-page">
      <h1 className="text-3xl sm:text-4xl">One line of fathers</h1>
      <NamesMissing what="Where the languages are spoken" />
      <p className="mt-2 max-w-[65ch] text-muted-foreground">
        The Y chromosome passes from father to son almost unchanged, so men who share a mark on it share an ancestor. Follow a line to the peoples and languages the atlas ties it to.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-sm font-medium">Choose a line</p>
          <LanguagePicker label="Line" what="line" languages={(lines?.haplogroups ?? []).map(({ id, name, geographicOrigin }) => ({ id, name: geographicOrigin ? `${name}, from ${geographicOrigin}` : name }))} fallback={line?.name ?? 'R1b'} value={chosen} onChange={setChosen} />
        </div>
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files[0]); }} data-testid="ancestry-dropzone">
          <p className="mb-1.5 text-sm font-medium">Or find your own</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-dashed border-input px-3 focus-within:ring-2 focus-within:ring-ring hover:bg-accent">
            <Upload className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            Your file from 23andMe or AncestryDNA
            <input type="file" accept=".txt,.csv,.tsv,text/plain" className="sr-only" data-testid="ancestry-file-input" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <p className="mt-1.5 text-sm text-muted-foreground">It is read in your browser and never uploaded. Only the name of the line, such as R1b, is looked up.</p>
        </div>
      </div>

      {reading && (
        <div className="mt-6 rounded-lg border bg-card p-4" role="status" data-testid="ancestry-reading">
          <p className="text-sm text-muted-foreground" data-testid="ancestry-file-meta">{reading.file}: {reading.snps.toLocaleString('en')} markers read</p>
          {reading.problem ? <p className="mt-1">{reading.problem}</p> : (
            <p className="mt-1">Your line is <strong>{reading.found!.label}</strong>. {Math.round(reading.found!.confidence * 100)}% of the marks that lead to it are in your file: {reading.found!.derivedMarkers.join(', ')}.</p>
          )}
        </div>
      )}

      {error ? (
        <div className="mt-8 space-y-4" role="alert">
          <p>This line could not be loaded.</p>
          <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
        </div>
      ) : !data ? (
        <div className="mt-8 h-72 animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the line" />
      ) : (
        <section className="mt-10" data-testid="ancestry-results">
          <h2 className="text-3xl">{line?.name ?? chosen}{own && <span className="ml-3 align-middle font-sans text-sm font-normal text-highlight">your line</span>}</h2>
          {line && <p className="mt-1 text-lg">{[line.geographicOrigin && `Thought to have arisen in ${line.geographicOrigin}`, line.timeOrigin !== null && yearsAgo(line.timeOrigin)].filter(Boolean).join(', ')}</p>}
          {line?.geographicOrigin && <p className="mt-1 text-muted-foreground">Origins this old are worked out from people alive today and a few old bones, and scholars do not agree on them all.</p>}
          {nothing && <p className="mt-6 text-muted-foreground">No people, language or cuisine is tied to this line in the atlas.</p>}
          <p className="mt-3 max-w-[65ch] text-muted-foreground">It is one line of ancestors among thousands, so it says little about who a person is or what their family spoke.</p>
          {areas.length + dots.length > 0 && (
            <figure className="mt-6">
              <h3 className="mb-2 text-xl">{dots.length > 0 ? 'Where its languages are spoken' : 'Its peoples and states'}</h3>
              <div className="h-80 overflow-hidden rounded-lg border sm:h-96"><Suspense fallback={<div className="h-full animate-pulse bg-muted" />}><AreasMap areas={areas} dots={dots} /></Suspense></div>
              <figcaption className="mt-2 text-sm text-muted-foreground">{[dots.length > 0 && `Each dot is one of ${dots.length.toLocaleString('en')} languages of the families named below. It is not a count of the people who carry the line, and creoles are left out.`, areas.length > 0 && 'The areas are peoples and states it is found among, each at its own time, outlined roughly.'].filter(Boolean).join(' ')}</figcaption>
            </figure>
          )}
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            {data.spoke.length > 0 && (
              <div>
                <h3 className="border-b pb-2 text-xl">Languages it is found with</h3>
                <ul>
                  {data.spoke.map(({ familyId, familyName, sampleLanguages }) => (
                    <li key={familyId} className="border-b py-3">
                      <Link href={recordPath('language-family', familyId)} className="font-medium text-primary underline-offset-4 hover:underline">{familyName}</Link>
                      {sampleLanguages.length > 0 && <span className="block text-sm text-muted-foreground">Such as {[...new Set(sampleLanguages.map((name) => languageName(name, name)))].join(', ')}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {data.livedAmong.length > 0 && (
              <div>
                <h3 className="border-b pb-2 text-xl">Peoples and states</h3>
                <ul>{data.livedAmong.map(({ civilizationId, name }) => <li key={civilizationId} className="border-b py-3"><Link href={recordPath('civilization', civilizationId)} className="font-medium text-primary underline-offset-4 hover:underline">{name}</Link>{years(civilizationId) && <span className="block text-sm text-muted-foreground">{years(civilizationId)}</span>}</li>)}</ul>
              </div>
            )}
            {data.ate.length > 0 && (
              <div>
                <h3 className="border-b pb-2 text-xl">What they cook</h3>
                <ul>{data.ate.map(({ cuisineId, name, region }) => <li key={cuisineId} className="border-b py-3"><Link href={recordPath('cuisine', cuisineId)} className="font-medium text-primary underline-offset-4 hover:underline">{name}</Link><span className="block text-sm text-muted-foreground">{region}</span></li>)}</ul>
              </div>
            )}
            {data.divergences.length > 0 && (
              <div>
                <h3 className="border-b pb-2 text-xl">Where genes and speech part</h3>
                <ul>{data.divergences.map(({ annotation, languageFamilyName }) => <li key={annotation} className="border-b py-3"><span className="font-medium">{languageFamilyName}</span><span className="block text-sm text-muted-foreground">{annotation}</span></li>)}</ul>
              </div>
            )}
          </div>
          <details open className="mt-8 rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-medium">What this can and cannot tell you</summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground" data-testid="ancestry-caveats">{data.caveats.filter((caveat) => reading || !caveat.startsWith('Your raw genetic data')).map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
          </details>
        </section>
      )}
    </div>
  );
}
