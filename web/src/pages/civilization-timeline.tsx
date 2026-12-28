import { LoadFailed } from "@/components/shared/LoadFailed";
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LaneTimeline, NOT_RECORDED, groupSpans, type Span } from '@/components/visualizations/LaneTimeline';
import { Button } from '@/components/ui/button';
import { formatYear } from '@/lib/data-explorer/format-year';
import { recordPath } from '@/lib/record';
import type { CivilizationFeature } from '@/lib/visualization/geospatial-types';

type Civilization = CivilizationFeature['properties'];

/** Where the lands of a civilization lay, going by its name and its languages. */
function inferRegion(civ: CivilizationFeature['properties']): string | null {
  const langIds = civ.associatedLanguageIds ?? [];
  const id = civ.civilizationId ?? '';
  const name = civ.name ?? '';

  const patterns: Array<[RegExp, string]> = [
    [/han-dynasty|tang-dynasty|song-dynasty|ming-dynasty|qing-dynasty|shang-dynasty|zhou-dynasty|qin-dynasty/i, 'East Asia'],
    [/heian|nara|tokugawa/i, 'East Asia'],
    [/goryeo|joseon/i, 'East Asia'],
    [/xiongnu|mongol|golden-horde|timurid/i, 'Central Asia'],
    [/sogdian|khwarazmian/i, 'Central Asia'],
    [/srivijaya|majapahit|khmer|ayutthaya|pagan|dai-viet/i, 'Southeast Asia'],
    [/maurya|gupta|chola|vijayanagara|delhi-sultanate|mughal|kushan|indus-valley/i, 'South Asia'],
    [/tibetan/i, 'Central Asia'],
    [/roman|byzantine|hre|carolingian|kievan|viking|celtic/i, 'Europe'],
    [/spanish-empire|portuguese-empire|british-empire/i, 'Europe'],
    [/persian|achaemenid|sasanian|safavid|seljuk|parthian/i, 'Middle East'],
    [/umayyad|abbasid/i, 'Middle East'],
    [/ottoman/i, 'Middle East'],
    [/sumerian|akkadian|babylonian|assyrian|hittite|lydian|urartu|elamite|nabataean/i, 'Middle East'],
    [/ancient-egypt|kingdom-of-kush|axum|ghana-empire|mali|songhai|great-zimbabwe|zulu|benin|ethiopian|kanem|swahili|kingdom-of-punt/i, 'Africa'],
    [/aztec|inca|maya|olmec|zapotec|toltec|muisca|tiwanaku|mississippian|haudenosaunee/i, 'Americas'],
    [/minoan|mycenaean|ancient-greece|carthage|phoenicia/i, 'Mediterranean'],
  ];

  for (const [pattern, region] of patterns) {
    if (pattern.test(id) || pattern.test(name)) return region;
  }

  if (langIds.some((l: string) => ['cmn', 'jpn', 'kor'].includes(l))) return 'East Asia';
  if (langIds.some((l: string) => ['san', 'hin', 'tam', 'kan', 'tel'].includes(l))) return 'South Asia';
  if (langIds.some((l: string) => ['arb', 'fas', 'tur'].includes(l))) return 'Middle East';
  if (langIds.some((l: string) => ['lat', 'fra', 'deu', 'eng', 'spa', 'por'].includes(l))) return 'Europe';

  return null;
}

const GROUPINGS = {
  region: { label: 'Region', of: inferRegion },
  politics: { label: 'Kind of rule', of: (civ: Civilization) => civ.politicalStructure },
  script: { label: 'Script', of: (civ: Civilization) => civ.writingSystems?.[0] },
};

export default function CivilizationTimeline() {
  const [grouping, setGrouping] = useState<keyof typeof GROUPINGS>('region');
  const { data, error, refetch } = useQuery<{ features: CivilizationFeature[] }>({ queryKey: ['/api/map/civilizations'] });

  const all = data?.features.map(({ properties }) => properties) ?? [];
  const dated = useMemo(
    () => (data?.features ?? []).flatMap(({ properties: civ }) => (civ.timePeriod.start === null ? [] : [{ civ, start: civ.timePeriod.start, end: civ.timePeriod.end }])),
    [data],
  );
  const groups = useMemo(() => {
    const { of } = GROUPINGS[grouping];
    return groupSpans(dated.map(({ civ, start, end }): Span => ({
      id: civ.civilizationId, name: civ.name, start, end, group: of(civ) || NOT_RECORDED,
      lines: [civ.capital ? `Capital: ${civ.capital}` : undefined], href: recordPath('civilization', civ.civilizationId),
    })));
  }, [dated, grouping]);

  /** What the chart shows at a glance, for one who does not want to read every bar. */
  const telling = useMemo(() => {
    const ended = dated.flatMap(({ civ, start, end }) => (end === null ? [] : [{ id: civ.civilizationId, name: civ.name, years: end - start }])).sort((a, b) => b.years - a.years);
    const centuries = Array.from({ length: 80 }, (_, i) => -6000 + i * 100).map((year) => ({ year, count: dated.filter(({ start, end }) => start <= year && (end ?? start) >= year).length }));
    const fullest = centuries.reduce((most, each) => (each.count > most.count ? each : most), centuries[0]);
    return ended.length > 1 && { centuries, longest: ended[0].id, words: `The ${ended[0].name} lasted longest, about ${(Math.round(ended[0].years / 100) * 100).toLocaleString('en')} years. The most at one time, ${fullest.count}, stood around ${formatYear(fullest.year || 1)}.` };
  }, [dated]);

  if (error) {
    return (
      <LoadFailed page what="The civilizations" retry={refetch} />
    );
  }

  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-3xl sm:text-4xl">Civilizations through time</h1>
          <p className="mt-2 max-w-[65ch] text-lg text-muted-foreground">
            {data
              ? <>{dated.length} civilizations{all.length > dated.length && `, and ${all.length - dated.length} more with no recorded date`}. {telling && telling.words}</>
              : 'Loading the civilizations…'}
          </p>
        </div>
        <div role="group" aria-label="Group by" className="flex rounded-md border bg-card p-0.5 text-sm">
          {Object.entries(GROUPINGS).map(([key, { label }]) => (
            <button key={key} type="button" aria-pressed={grouping === key} onClick={() => setGrouping(key as keyof typeof GROUPINGS)} className={`rounded px-3 py-1.5 ${grouping === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
          ))}
        </div>
      </div>

      <div className="mt-6" data-testid="civilization-chart">
        {data && dated.length === 0 ? <p>There are no dated civilizations to draw yet.</p> : data ? <LaneTimeline groups={telling ? groups.map((group) => ({ ...group, spans: group.spans.map((span) => ({ ...span, told: span.id === telling.longest })) })) : groups} counts={telling ? telling.centuries : undefined} /> : <div className="h-[60dvh] animate-pulse rounded-lg bg-muted" role="status" aria-label="Loading the civilizations" />}
      </div>
    </div>
  );
}
