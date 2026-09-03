/**
 * Corpus trust-tier report (US-004): breaks the curated corpus down by trust
 * tier and tracks **auto-admission readiness** over time — how much of the
 * human-curated lexicon corpus is independently QID-anchored + reference-backed
 * (and would auto-admit to the shared graph on its own merits).
 *
 * Every pinakes lexicon row is human-curated, so in the shared graph the
 * whole app corpus is the `curated` tier (auto-admission never writes
 * `data/source/lexicons/*.tsv`). The readiness breakdown is the growth metric: as US-003's
 * QID backfill converges the corpus with the global identity space, the
 * auto-admitted share rises.
 *
 * Emits two committed artifacts so the composition is diffable + reviewable:
 *   - docs/reference/corpus-tier-report.json  (deterministic; asserted against the live corpus by a test)
 *   - docs/explanation/corpus-tier-report.md    (human-readable table)
 *
 * The classification + aggregation live in the shared data-quality-scorer service
 * (scripts/lib/data-quality-scorer.ts) so `/api/data-quality` — now served by the
 * Python `analytics/quality.py` — and this report stay one statement about the corpus. Run after any data change that moves a node lexicon's
 * QID/source_url coverage:
 *   npx tsx scripts/corpus-tier-report.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  buildCorpusTierReport,
  unknownLicenseRows,
  type CorpusLicenseComposition,
  type CorpusTierReport,
} from "./lib/data-quality-scorer";
import { trustTierMeta } from "@contracts/trust-tier";
import type { StoredLicenseTier } from "@contracts/egress-policy";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const LEXICONS_DIR = path.join(REPO_ROOT, "data", "source", "lexicons");
const JSON_OUT = path.join(REPO_ROOT, "docs", "reference", "corpus-tier-report.json");
const MD_OUT = path.join(REPO_ROOT, "docs", "explanation", "corpus-tier-report.md");

/** Reader-facing names for the stored partitions (the report is read by humans). */
const LICENSE_TIER_LABELS: Record<StoredLicenseTier, string> = {
  core: "Permissive core",
  "share-alike": "Share-alike overlay",
  "non-commercial": "Non-commercial",
  unstamped: "Unstamped (structural)",
  unknown: "Unknown (fail-closed)",
};

const LICENSE_TIER_MEANING: Record<StoredLicenseTier, string> = {
  core: "CC0 / CC-BY \u2014 redistributable, credit only",
  "share-alike": "CC-BY-SA \u2014 redistributable, duty inherited by adaptations",
  "non-commercial": "CC-BY-NC(-SA) \u2014 quarantined from commercial redistribution",
  unstamped: "blank cell \u2014 structural rows carrying no third-party content",
  unknown: "unverified or unregistered \u2014 all-rights-reserved until a human checks",
};

/** Count fail-closed license cells across the complete lexicon corpus. */
export function countUnknownLicenseRows(lexiconsDir: string): number {
  let count = 0;
  for (const file of fs.readdirSync(lexiconsDir).filter((name) => name.endsWith(".tsv"))) {
    const lines = fs.readFileSync(path.join(lexiconsDir, file), "utf8").split(/\r?\n/);
    const header = lines[0]?.split("\t") ?? [];
    const licenseIndex = header.indexOf("license");
    if (licenseIndex < 0) continue;
    for (const line of lines.slice(1)) {
      if (line.trim() === "") continue;
      if ((line.split("\t")[licenseIndex] ?? "").trim() === "unknown") count++;
    }
  }
  return count;
}

/**
 * The licence ratchet (113 US-3): `unknown` is fail-closed, so a row lands there
 * exactly when nobody has verified what its source permits. Growth therefore means
 * an acquisition landed without a verified licence — **a failure, not a note** — and
 * regenerating the snapshot must not be the way to launder it. Returns the refusal
 * message, or `null` when the count held or fell.
 *
 * `previous` is the committed snapshot; a snapshot predating this field ratchets
 * nothing (there is no prior count to compare against, not a licence to grow).
 */
export function checkUnknownLicenseRatchet(
  previous: CorpusLicenseComposition | undefined,
  next: CorpusLicenseComposition,
): string | null {
  if (previous === undefined) return null;
  const before = unknownLicenseRows(previous);
  const after = unknownLicenseRows(next);
  if (after <= before) return null;
  const grew = new Map(previous.unregistered.map((u) => [u.license, u.rows]));
  const offenders = next.unregistered
    .filter((u) => u.rows > (grew.get(u.license) ?? 0))
    .map((u) => `${u.license} (${(grew.get(u.license) ?? 0)} \u2192 ${u.rows})`);
  return (
    `corpus-tier-report: unknown-licence rows grew ${before} \u2192 ${after} ` +
    `(+${after - before}). A source was ingested without a verified licence; ` +
    `register its SPDX id in pinakes-engine's schema/license_class.py and stamp the ` +
    `rows, or withdraw the ingest. Grew: ${offenders.join(", ") || "(no new value \u2014 an existing one gained rows)"}`
  );
}

/** The committed snapshot's licence composition, or `undefined` if it has none yet. */
export function committedLicenseComposition(
  jsonPath: string = JSON_OUT,
): CorpusLicenseComposition | undefined {
  if (!fs.existsSync(jsonPath)) return undefined;
  const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf-8")) as Partial<CorpusTierReport>;
  return parsed.licenseComposition;
}

/**
 * The `Status · Updated · Owner` banner the documentation standard requires of every file
 * under `docs/`. It is EMITTED, not hand-added: this document is generated, so a banner
 * edited into the committed markdown would be erased by the next regeneration — and the
 * "committed markdown matches a fresh render" test would go red first. Bump `UPDATED` when
 * the rendered content changes.
 */
const DOC_UPDATED = "2026-08-27";
const DOC_BANNER = `> **Status:** Current \u00b7 **Updated:** ${DOC_UPDATED} \u00b7 **Owner:** pinakes`;

/** Pure: renders the tier report as a Markdown document (deterministic). */
export function renderMarkdown(
  report: CorpusTierReport,
  unknownLicenseRows = 0,
): string {
  const lines: string[] = [];
  lines.push("# Corpus Trust-Tier Report");
  lines.push("");
  lines.push(DOC_BANNER);
  lines.push("");
  lines.push(
    "Trust-tier composition of the corpus (US-004). Generated by " +
      "`scripts/corpus-tier-report.ts`; kept in sync with " +
      "`scripts/lib/data-quality-scorer.ts` (surfaced live at `/api/data-quality`).",
  );
  lines.push("");
  lines.push(
    `Every lexicon row is human-curated, so in the shared graph the whole app ` +
      `corpus occupies the **${trustTierMeta(report.graphTier).label}** tier — ` +
      `auto-admission never writes \`data/source/lexicons/*.tsv\`. The breakdown below is ` +
      `**auto-admission readiness**: how each curated node row would classify by ` +
      `its own provenance.`,
  );
  lines.push("");
  lines.push(
    `**${report.totalNodeRows} node rows; ` +
      `${Math.round(report.autoAdmissionReadyRate * 1000) / 10}% ` +
      `auto-admission-ready (QID-anchored + reference-backed).**`,
  );
  lines.push(
    `**License curation backlog:** ${unknownLicenseRows} rows carry the fail-closed ` +
      `\`unknown\` sentinel across the complete lexicon corpus.`,
  );
  lines.push("");
  lines.push(
    "| Tier | Node rows | w/ QID | w/ source_url | fully provenanced | avg confidence |",
  );
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const b of report.byTier) {
    const avg = b.avgConfidence === null ? "—" : `${Math.round(b.avgConfidence * 100)}%`;
    lines.push(
      `| ${trustTierMeta(b.tier).label} | ${b.nodeRows} | ${b.withWikidataQid} | ` +
        `${b.withSourceUrl} | ${b.fullyProvenanced} | ${avg} |`,
    );
  }
  lines.push("");
  lines.push("## Containment disclosure");
  lines.push("");
  lines.push(
    "The readiness table above classifies with `source` omitted, so it cannot see " +
      "where a row came from. This does: it counts the node rows belonging to a " +
      "**contained** tier (`tiers.CONTAINED_TIERS`) — a personal-tier source, or a " +
      "generated Insimul world — which are excluded from every open-data surface by " +
      "construction and are expected to read zero here.",
  );
  lines.push("");
  lines.push(
    `**${report.containment.containedNodeRows} contained node rows; ` +
      `synthetic fraction ${Math.round(report.containment.syntheticFraction * 1000) / 10}%.**`,
  );
  lines.push("");
  lines.push("| Contained tier | Node rows |");
  lines.push("|---|---:|");
  for (const b of report.containment.byTier) {
    lines.push(`| ${b.tier} | ${b.nodeRows} |`);
  }
  lines.push("");
  lines.push("## Licence-tier composition");
  lines.push("");
  lines.push(
    "The **redistribution** partition every row of the *complete* corpus was " +
      "admitted into (`STORED_LICENSE_TIERS`) — node, edge and attribute files alike, " +
      "because a share-alike duty rides on an edge row exactly as it does on a node. " +
      "This is a different axis from the trust tiers above: trust asks whether a row " +
      "would auto-admit, licence asks what may be redistributed and under which terms. " +
      "`unknown` is fail-closed and **ratcheted** — a growth means a source was " +
      "ingested without a verified licence and is a build failure.",
  );
  lines.push("");
  lines.push(`**${report.licenseComposition.totalRows} rows across the complete corpus.**`);
  lines.push("");
  lines.push("| Licence tier | Rows | Share | What it permits |");
  lines.push("|---|---:|---:|---|");
  for (const b of report.licenseComposition.byTier) {
    const share =
      report.licenseComposition.totalRows > 0
        ? `${Math.round((b.rows / report.licenseComposition.totalRows) * 1000) / 10}%`
        : "\u2014";
    lines.push(`| ${LICENSE_TIER_LABELS[b.tier]} | ${b.rows} | ${share} | ${LICENSE_TIER_MEANING[b.tier]} |`);
  }
  lines.push("");
  if (report.licenseComposition.unregistered.length > 0) {
    lines.push(
      "The stored values behind `unknown`, most-frequent first — the licence " +
        "curation backlog, named rather than totalled. A value here that reads as " +
        "*data* rather than as a licence is a misaligned grid, not a licensing " +
        "question: it means those rows have more columns than the header declares, " +
        "so the `license` index lands on some other field.",
    );
    lines.push("");
    lines.push("| Stored `license` cell | Rows |");
    lines.push("|---|---:|");
    for (const u of report.licenseComposition.unregistered) {
      lines.push(`| \`${u.license}\` | ${u.rows} |`);
    }
    lines.push("");
  }
  lines.push("## Per node-file readiness");
  lines.push("");
  lines.push("| File | Node type | Rows | Auto-admission ready |");
  lines.push("|---|---|---:|---:|");
  for (const f of report.files) {
    lines.push(
      `| ${f.file} | ${f.node} | ${f.nodeRows} | ${f.autoAdmissionReady} |`,
    );
  }
  lines.push("");
  lines.push(
    "*Tiers use the shared classifier (`contracts/trust-tier.ts`), the TS mirror of " +
      "pinakes-engine's `orchestrate/tiers.py` `classify_tier`. See the JSON report " +
      "for the machine-readable form.*",
  );
  lines.push("");
  return lines.join("\n");
}

export function buildReport(lexiconsDir: string): CorpusTierReport {
  return buildCorpusTierReport(lexiconsDir);
}

export function writeReport(
  report: CorpusTierReport,
  unknownLicenseRows = countUnknownLicenseRows(LEXICONS_DIR),
): void {
  fs.writeFileSync(JSON_OUT, `${JSON.stringify(report, null, 2)}\n`, "utf-8");
  fs.writeFileSync(MD_OUT, renderMarkdown(report, unknownLicenseRows), "utf-8");
}

// Run-as-CLI guard.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))
) {
  const report = buildReport(LEXICONS_DIR);
  // Ratchet BEFORE writing: overwriting the snapshot is what would erase the
  // evidence, so an unverified-licence ingest must not be able to regenerate its
  // way past the check.
  const refusal = checkUnknownLicenseRatchet(
    committedLicenseComposition(),
    report.licenseComposition,
  );
  if (refusal !== null) {
    console.error(refusal);
    process.exitCode = 1;
  } else {
    writeReport(report);
    const readyPct = Math.round(report.autoAdmissionReadyRate * 1000) / 10;
    const licence = report.licenseComposition.byTier
      .map((b) => `${b.tier} ${b.rows}`)
      .join(", ");
    console.log(
      `corpus-tier-report: ${report.totalNodeRows} node rows, ${readyPct}% auto-admission-ready`,
    );
    console.log(`  licence tiers (${report.licenseComposition.totalRows} rows): ${licence}`);
    console.log(`  wrote ${path.relative(REPO_ROOT, JSON_OUT)} + ${path.relative(REPO_ROOT, MD_OUT)}`);
  }
}
