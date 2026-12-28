import type { CultureProfile } from "@contracts/types";

const SOCIAL_ORG_LABELS: Record<string, string> = {
  egalitarian: "Egalitarian",
  chiefdom: "Chiefdom",
  state: "State",
  empire: "Empire",
};

const SUBSISTENCE_LABELS: Record<string, string> = {
  "hunter-gatherer": "Hunting and gathering",
  pastoral: "Herding",
  agricultural: "Farming",
  maritime: "The sea",
  mixed: "Several ways at once",
};

const URBANISM_LABELS: Record<string, string> = {
  nomadic: "Camps, moving on",
  village: "Villages",
  town: "Towns",
  "city-state": "City-states",
  metropolis: "Large cities",
};

const TECH_LABELS: Record<string, string> = {
  stone: "Stone Age",
  copper: "Copper Age",
  bronze: "Bronze Age",
  iron: "Iron Age",
  steel: "Steel Age",
  industrial: "Industrial",
};

export function formatReportYear(year: number): string {
  if (year < 0) return `${Math.abs(year)} BCE`;
  return `${year} CE`;
}

export function formatReportTimePeriod(start: number, end: number): string {
  return `${formatReportYear(start)} \u2013 ${formatReportYear(end)}`;
}

export function formatReportPopulation(pop: number | null | undefined): string {
  if (pop == null) return "Unknown";
  if (pop >= 1_000_000) {
    const value = pop / 1_000_000;
    return `${value.toFixed(pop % 1_000_000 === 0 ? 0 : 1)} million`;
  }
  if (pop >= 1_000) return `${Math.round(pop / 1_000)}K`;
  return pop.toLocaleString('en');
}

export function humanizeSocialOrganization(value: string): string {
  return SOCIAL_ORG_LABELS[value] || value;
}

export function humanizeSubsistence(value: string): string {
  return SUBSISTENCE_LABELS[value] || value;
}

export function humanizeUrbanism(value: string): string {
  return URBANISM_LABELS[value] || value;
}

export function humanizeTechnology(value: string): string {
  return TECH_LABELS[value] || value;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ReportMediaAsset {
  id: string;
  title: string;
  sourceUrl: string;
  license?: string;
  attribution?: string;
  primary?: boolean;
}

export interface ReportSocioCulturalSummary {
  languages?: { id: string; name?: string }[];
  religions?: { id: string; name?: string }[];
  writingSystems?: { id: string; name?: string }[];
  artTraditions?: { id: string; name?: string }[];
  musicTraditions?: { id: string; name?: string }[];
  architecturalStyles?: { id: string; name?: string }[];
  literaryTraditions?: { id: string; name?: string }[];
  cuisine?: { id: string; name?: string } | null;
}

export interface BuildReportOptions {
  profile: CultureProfile;
  media?: ReportMediaAsset[];
  socioCultural?: ReportSocioCulturalSummary;
  shareUrl?: string;
  /** A drawing of where its settlements lie */
  placesMap?: string;
  generatedAt?: Date;
}

/** On the site the report takes its colours, light or dark; saved as a file or printed, those after the comma. */
export const REPORT_CSS = `
  .report {
    --ink: var(--foreground, #1c2a2e); --soft: var(--muted-foreground, #56646a); --line: var(--border, #ddd8cc);
    --tint: var(--muted, #f0ebe2); --mark: var(--primary, #0f5e6b);
    max-width: 1152px; margin: 0 auto; padding: 48px clamp(16px, 4vw, 24px); color: var(--ink); line-height: 1.6;
    font-family: var(--font-sans, system-ui, sans-serif);
  }
  .report *, .report *::before, .report *::after { box-sizing: border-box; }
  .report h1, .report h2, .report h3 { font-family: var(--font-serif, Georgia, serif); font-weight: 600; line-height: 1.2; }
  .report h1 { font-size: clamp(32px, 6vw, 44px); margin: 0 0 8px; }
  .report h2 { font-size: 24px; margin: 0 0 14px; }
  .report h3 { font-size: 17px; margin: 18px 0 6px; }
  .report p { margin: 0 0 10px; max-width: 68ch; }
  .report section { margin-top: 36px; padding-top: 24px; border-top: 1px solid var(--line); break-inside: avoid; }
  .report .subtitle { color: var(--soft); margin: 0 0 16px; }
  .report .badges { color: var(--soft); margin: 0 0 16px; }
  .report .badge:not(:last-child)::after { content: " · "; }
  .report .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 16px 24px; margin: 8px 0 24px; }
  .report .stat-label { color: var(--soft); font-size: 14px; margin: 0; }
  .report .stat-value { font-size: 18px; font-weight: 600; margin: 0; }
  .report .pill-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; padding: 0; list-style: none; }
  .report .pill-list li { font-size: 14px; padding: 4px 10px; border-radius: 6px; background: var(--tint); }
  .report .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; margin: 12px 0; }
  .report .gallery figure { margin: 0; }
  .report .gallery img { width: 100%; height: 200px; object-fit: cover; display: block; border-radius: 6px; background: var(--tint); }
  .report .gallery figcaption { font-size: 13px; color: var(--soft); padding: 6px 0; }
  .report .timeline { margin: 14px 0; }
  .report .timeline-track { height: 14px; background: var(--tint); border-radius: 7px; position: relative; overflow: hidden; }
  .report .timeline-fill { position: absolute; top: 0; bottom: 0; background: var(--mark); border-radius: 7px; }
  .report .timeline-zero { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--soft); }
  .report .timeline-axis { display: flex; justify-content: space-between; font-size: 13px; color: var(--soft); margin-top: 4px; }
  .report .timeline-axis { position: relative; }
  .report .timeline-axis span:nth-child(2) { position: absolute; transform: translateX(-50%); }
  .report .cover { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: 24px 40px; align-items: start; }
  .report .columns { columns: 3 220px; column-gap: 32px; }
  .report .columns h3 { break-after: avoid; }
  .report .columns h3:first-child { margin-top: 0; }
  .report .columns ul, .report .columns p { break-inside: avoid; }
  .report .places { display: block; width: 100%; max-width: 720px; border: 1px solid var(--line); border-radius: 8px; margin: 12px 0; font-size: 14px; }
  .report .places rect { fill: var(--map-water, #dfe8ea); }
  .report .places path { fill: var(--map-land, #f7f5ef); stroke: var(--map-coast, #b5c4c8); }
  .report .places circle { fill: var(--mark); stroke: var(--map-land, #fff); stroke-width: 2; }
  .report .places text { fill: var(--ink); stroke: var(--map-land, #fff); stroke-width: 4; paint-order: stroke; }
  .report .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid var(--line); font-size: 14px; color: var(--soft); overflow-wrap: anywhere; }
  .report .footer a { color: var(--mark); }
  .report .no-print { margin-top: 20px; }
  .report .no-print button { min-height: 44px; padding: 0 16px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  @media print {
    .report { --ink: #000; --soft: #444; --line: #bbb; --tint: #eee; --mark: #0f5e6b; padding: 0; max-width: none; }
    .report .no-print { display: none !important; }
  }
  @page { size: A4; margin: 18mm 16mm; }
`;

/**
 * What to call something a profile lists. A profile may name a place outright, or give an
 * id that no record has: that is spelled out ("mohenjo-daro" as "Mohenjo Daro"), unless
 * it is only a number such as "art-003", which names nothing.
 */
export function nameFromId(id: string): string | undefined {
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(id)) return id;
  if (/\d/.test(id)) return undefined;
  return id.replace(/[-_]/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function renderPillList(title: string, ids: string[]): string {
  const items = ids.map(nameFromId).filter((name) => name !== undefined);
  if (!items.length) return "";
  const pills = items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  return `<h3>${escapeHtml(title)}</h3><ul class="pill-list">${pills}</ul>`;
}

function renderNamedPillList(
  title: string,
  items: { id: string; name?: string }[] | undefined,
): string {
  if (!items || !items.length) return "";
  const labels = items.map((item) => item.name || item.id);
  return renderPillList(title, labels);
}

function renderTimeline(start: number, end: number): string {
  const timelineMin = -5000;
  const timelineMax = 2030;
  const range = timelineMax - timelineMin;
  const left = Math.max(0, Math.min(100, ((start - timelineMin) / range) * 100));
  const width = Math.max(1, Math.min(100 - left, ((end - start) / range) * 100));
  const zeroLeft = ((0 - timelineMin) / range) * 100;
  return `
    <div class="timeline" aria-label="Historical position timeline">
      <div class="timeline-track">
        <span class="timeline-fill" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></span>
        <span class="timeline-zero" style="left:${zeroLeft.toFixed(2)}%"></span>
      </div>
      <div class="timeline-axis"><span>5000 BCE</span><span style="left:${zeroLeft.toFixed(2)}%">1 CE</span><span>Today</span></div>
    </div>
  `;
}

function renderGallery(media: ReportMediaAsset[] | undefined): string {
  if (!media || media.length === 0) return "";
  const items = media
    .slice(0, 8)
    .map((asset) => {
      const caption = [asset.title, asset.attribution].filter(Boolean).join(" \u2014 ");
      return `
        <figure>
          <img src="${escapeHtml(asset.sourceUrl)}" alt="${escapeHtml(asset.title)}" loading="lazy" />
          <figcaption>${escapeHtml(caption)}</figcaption>
        </figure>
      `;
    })
    .join("");
  return `<section><h2>Gallery</h2><div class="gallery">${items}</div></section>`;
}

export function buildCultureProfileReportHtml(options: BuildReportOptions): string {
  const { profile, media, socioCultural, shareUrl, placesMap = "", generatedAt } = options;
  const generated = generatedAt ?? new Date();

  const timePeriod = formatReportTimePeriod(profile.timePeriodStart, profile.timePeriodEnd);
  const socialLabel = humanizeSocialOrganization(profile.socialOrganization);
  const subsistenceLabel = humanizeSubsistence(profile.subsistenceType);
  const urbanismLabel = humanizeUrbanism(profile.urbanismLevel);
  const techLabel = humanizeTechnology(profile.technologyLevel);
  const populationLabel = formatReportPopulation(profile.populationEstimate);

  const alternateNames =
    profile.alternateNames.length > 0
      ? `<p class="subtitle">Also known as ${escapeHtml(profile.alternateNames.join(", "))}</p>`
      : "";

  const sharePart = shareUrl
    ? `<p><a href="${escapeHtml(shareUrl)}">${escapeHtml(shareUrl)}</a></p>`
    : "";

  const sourcesPart =
    profile.sources.length > 0
      ? `<section class="sources"><h2>Sources</h2><p>${profile.sources.map(escapeHtml).join("; ")}</p></section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(profile.name)} \u2014 Pinakes</title>
  <style>body { margin: 0; }${REPORT_CSS}</style>
</head>
<body>
  <div class="report" data-culture-id="${escapeHtml(profile.id)}">
    <header class="cover">
      <div>
      <h1>${escapeHtml(profile.name)}</h1>
      ${alternateNames}
      <div class="badges">
        <span class="badge">${escapeHtml(timePeriod)}</span>
        <span class="badge">${escapeHtml(profile.region)}</span>
        <span class="badge">${escapeHtml(socialLabel)}</span>
      </div>
      <p>${escapeHtml(profile.summaryDescription)}</p>
      ${renderTimeline(profile.timePeriodStart, profile.timePeriodEnd)}
      </div>
      ${placesMap}
    </header>

    <section>
      <h2>Overview</h2>
      <div class="stats">
        <div class="stat"><p class="stat-label">Population</p><p class="stat-value">${escapeHtml(populationLabel)}</p></div>
        <div class="stat"><p class="stat-label">Lived in</p><p class="stat-value">${escapeHtml(urbanismLabel)}</p></div>
        <div class="stat"><p class="stat-label">Technology</p><p class="stat-value">${escapeHtml(techLabel)}</p></div>
        <div class="stat"><p class="stat-label">Lived by</p><p class="stat-value">${escapeHtml(subsistenceLabel)}</p></div>
      </div>
    </section>

    ${renderGallery(media)}

    <section>
      <h2>Culture</h2>
      <div class="columns">
      ${renderNamedPillList("Languages", socioCultural?.languages) || renderPillList("Languages", profile.associatedLanguageIds)}
      ${renderNamedPillList("Writing Systems", socioCultural?.writingSystems) || renderPillList("Writing Systems", profile.associatedWritingSystemIds)}
      ${renderNamedPillList("Religions", socioCultural?.religions) || renderPillList("Religions", profile.associatedReligionIds)}
      ${renderNamedPillList("Architectural Styles", socioCultural?.architecturalStyles) || renderPillList("Architectural Styles", profile.associatedArchitecturalStyleIds)}
      ${renderNamedPillList("Art Traditions", socioCultural?.artTraditions) || renderPillList("Art Traditions", profile.associatedArtTraditionIds)}
      ${renderNamedPillList("Music Traditions", socioCultural?.musicTraditions) || renderPillList("Music Traditions", profile.associatedMusicTraditionIds)}
      ${renderNamedPillList("Literary Traditions", socioCultural?.literaryTraditions) || renderPillList("Literary Traditions", profile.associatedLiteraryTraditionIds)}
      ${
        socioCultural?.cuisine
          ? `<h3>Cuisine</h3><p>${escapeHtml(socioCultural.cuisine.name || nameFromId(socioCultural.cuisine.id) || "Not recorded")}</p>`
          : profile.associatedCuisineId
            ? `<h3>Cuisine</h3><p>${escapeHtml(nameFromId(profile.associatedCuisineId) || "Not recorded")}</p>`
            : ""
      }
      </div>
    </section>

    <section>
      <h2>Places</h2>
      <p>${escapeHtml(profile.region)}</p>
      ${renderPillList("Settlements", profile.notableSettlements)}
    </section>

    ${sourcesPart}

    <footer class="footer">
      <p>Generated ${escapeHtml(generated.toISOString().slice(0, 10))} by Pinakes.</p>
      ${sharePart}
    </footer>
    <div class="no-print"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
  </div>
</body>
</html>`;
}

export function buildReportFilename(profile: CultureProfile): string {
  const slug = profile.id.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  return `culture-profile-${slug}.html`;
}
