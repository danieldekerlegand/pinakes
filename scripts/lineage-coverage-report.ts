/**
 * Deterministic coverage report for the curated cross-domain lineage DAG.
 *
 * The source artifact is cultural-lineages.tsv. This report deliberately counts
 * only edges whose endpoints resolve to named corpus domains; unresolved proto,
 * historical, cuisine/religion/genetics/trade endpoints remain visible as an
 * explicit backlog instead of being silently guessed.
 */
import fs from "node:fs";
import path from "node:path";
import { CANONICAL_SCHEMA } from "@contracts/canonical-schema";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
export const LINEAGE_FILE = path.join(LEXICONS_DIR, "cultural-lineages.tsv");
export const REPORT_FILE = path.join(REPO_ROOT, "docs", "reference", "cross-domain-lineage-coverage.json");

export const LINEAGE_DOMAINS = ["cuisine", "religion", "genetics", "trade", "language"] as const;
export type LineageDomain = (typeof LINEAGE_DOMAINS)[number];

export interface LineageCoverageReport {
  readonly generatedBy: string;
  readonly source: string;
  readonly schema: {
    readonly node: string;
    readonly edge: string;
    readonly relationshipVocabulary: readonly string[];
  };
  readonly target: { readonly minimumCrossDomainEdges: number; readonly domains: readonly string[] };
  readonly totals: { readonly edges: number; readonly resolvedEndpoints: number; readonly unresolvedEndpoints: number };
  readonly crossDomainEdges: Readonly<Record<string, number>>;
  readonly edgeTypes: Readonly<Record<string, number>>;
}

function rows(file: string): { id: string; name: string }[] {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const headers = lines.shift()?.split("\t") ?? [];
  const id = headers.indexOf("id");
  const name = headers.indexOf("name");
  return lines.map((line) => {
    const cells = line.split("\t");
    return { id: cells[id] ?? "", name: cells[name] ?? "" };
  });
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function endpointDomains(): Map<string, LineageDomain> {
  const domains = new Map<string, LineageDomain>();
  const files: [string, LineageDomain][] = [
    ["languages.tsv", "language"], ["cuisines.tsv", "cuisine"], ["religions.tsv", "religion"],
    ["trade-goods.tsv", "trade"], ["trade-routes.tsv", "trade"],
  ];
  for (const [file, domain] of files) {
    for (const row of rows(path.join(LEXICONS_DIR, file))) {
      if (row.id) domains.set(row.id, domain);
      if (row.name) domains.set(`name:${norm(row.name)}`, domain);
    }
  }
  return domains;
}

const RELATIONSHIP_TYPES: Readonly<Record<string, string>> = {
  // What an edge authored in the app is called
  ...Object.fromEntries(CANONICAL_SCHEMA.edgeTypes.map(({ name, type }) => [name, type])),
  // What the curated rows are called
  "split-from": "DESCENDS_FROM", "evolved-into": "DESCENDS_FROM", "gave-rise-to": "DESCENDS_FROM",
  "preceded-by": "DESCENDS_FROM", "associated-with": "DERIVED_FROM", "possibly-associated": "DERIVED_FROM",
  influenced: "INFLUENCED_BY", "derived-from": "DERIVED_FROM",
};

export function buildLineageCoverage(lineageFile: string = LINEAGE_FILE): LineageCoverageReport {
  const lines = fs.readFileSync(lineageFile, "utf8").split(/\r?\n/).filter(Boolean);
  const headers = lines.shift()?.split("\t") ?? [];
  const index = (column: string) => headers.indexOf(column);
  const domains = endpointDomains();
  const pairs: Record<string, number> = {};
  for (const left of LINEAGE_DOMAINS) for (const right of LINEAGE_DOMAINS) {
    if (left !== right) pairs[`${left}->${right}`] = 0;
  }
  const edgeTypes: Record<string, number> = {};
  let resolvedEndpoints = 0;
  let unresolvedEndpoints = 0;
  for (const line of lines) {
    const cells = line.split("\t");
    const sourceId = cells[index("source_id")] ?? "";
    const targetId = cells[index("target_id")] ?? "";
    const sourceName = cells[index("source_name")] ?? "";
    const targetName = cells[index("target_name")] ?? "";
    const sourceDomain = domains.get(sourceId) ?? domains.get(`name:${norm(sourceName)}`);
    const targetDomain = domains.get(targetId) ?? domains.get(`name:${norm(targetName)}`);
    if (sourceDomain && targetDomain) resolvedEndpoints++;
    else unresolvedEndpoints++;
    if (sourceDomain && targetDomain && sourceDomain !== targetDomain) pairs[`${sourceDomain}->${targetDomain}`]++;
    const relationship = RELATIONSHIP_TYPES[cells[index("relationship_type")] ?? ""] ?? "UNMAPPED";
    edgeTypes[relationship] = (edgeTypes[relationship] ?? 0) + 1;
  }
  return {
    generatedBy: "scripts/lineage-coverage-report.ts",
    source: "data/source/lexicons/cultural-lineages.tsv",
    schema: {
      node: "{id, name, domain}",
      edge: "{id, source_id, target_id, relationship_type, time_start?, time_end?, confidence, evidence_types, sources, license}",
      relationshipVocabulary: ["DESCENDS_FROM", "INFLUENCED_BY", "DERIVED_FROM"],
    },
    target: { minimumCrossDomainEdges: 100, domains: [...LINEAGE_DOMAINS] },
    totals: { edges: lines.length, resolvedEndpoints, unresolvedEndpoints },
    crossDomainEdges: pairs,
    edgeTypes: Object.fromEntries(Object.entries(edgeTypes).sort(([a], [b]) => a.localeCompare(b))),
  };
}

export function writeLineageCoverage(report: LineageCoverageReport, output: string = REPORT_FILE): void {
  fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const report = buildLineageCoverage();
  writeLineageCoverage(report);
  console.log(`lineage coverage: ${report.totals.edges} edges; ${report.totals.unresolvedEndpoints} with unresolved endpoints`);
}
