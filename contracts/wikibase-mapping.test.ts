import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  WIKIBASE_MAPPING,
  ALL_WIKIBASE_RANKS,
  CONSENSUS_DEPRECATED_CEILING,
  CONSENSUS_PREFERRED_FLOOR,
  assertValidWikibaseMapping,
  downstreamConsumer,
  edgeColumnMapping,
  effectiveLicenceTier,
  itemClassGroup,
  licencePartitionFor,
  hardSliceCase,
  hardSliceEntity,
  nodeColumnMapping,
  propertiesInPosition,
  referencedQueries,
  propertyForEdgeToken,
  wikibaseProperty,
  wikibaseRankFor,
  type WikibaseColumnMapping,
  type WikibaseMapping,
} from "./wikibase-mapping.ts";
import { CANONICAL_SCHEMA, CANONICAL_DELIMITER } from "./canonical-schema.ts";
import { CONFIDENCE_RUBRIC } from "./confidence-rubric.ts";
import { EGRESS_POLICY } from "./egress-policy.ts";
import { ALL_TRUST_TIERS, classifyTrustTier } from "./trust-tier.ts";

const LEXICONS_DIR = resolve(process.cwd(), "data", "source", "lexicons");

/** One lexicon row, by its `id` column — the worked examples are pinned to real rows. */
function lexiconRow(file: string, id: string): Record<string, string> {
  const text = readFileSync(resolve(LEXICONS_DIR, file), "utf8");
  const lines = text.split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(CANONICAL_DELIMITER);
  for (const line of lines.slice(1)) {
    const cells = line.split(CANONICAL_DELIMITER);
    if (cells[header.indexOf("id")] === id) {
      return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
    }
  }
  throw new Error(`${file}: no row with id ${id}`);
}

/** A deep clone the validator can be handed after a deliberate mutation. */
function mutated(edit: (draft: WikibaseMapping) => void): WikibaseMapping {
  const draft = JSON.parse(JSON.stringify(WIKIBASE_MAPPING)) as WikibaseMapping;
  edit(draft);
  return draft;
}

describe("canonical schema → Wikibase mapping (121 US-1)", () => {
  it("is well-formed", () => {
    expect(() => assertValidWikibaseMapping()).not.toThrow();
  });

  it("was designed against the committed canonical schema version", () => {
    expect(WIKIBASE_MAPPING.canonicalSchemaVersion).toBe(
      CANONICAL_SCHEMA.version,
    );
  });

  it("is total: every canonical column, node type and edge type has a destination", () => {
    const mapped = (entries: readonly WikibaseColumnMapping[]) =>
      new Set(entries.map((c) => c.column));

    const nodeCols = mapped(WIKIBASE_MAPPING.nodeColumns);
    expect(
      CANONICAL_SCHEMA.node.columns.filter((c) => !nodeCols.has(c.field)),
    ).toEqual([]);
    expect(nodeCols.size).toBe(CANONICAL_SCHEMA.node.columns.length);

    const edgeCols = mapped(WIKIBASE_MAPPING.edgeColumns);
    expect(
      CANONICAL_SCHEMA.edge.columns.filter((c) => !edgeCols.has(c.field)),
    ).toEqual([]);
    expect(edgeCols.size).toBe(CANONICAL_SCHEMA.edge.columns.length);

    const inferenceCols = mapped(WIKIBASE_MAPPING.learnedInferenceColumns);
    expect(
      CANONICAL_SCHEMA.learnedInference.columns.filter(
        (c) => !inferenceCols.has(c.field),
      ),
    ).toEqual([]);

    expect(WIKIBASE_MAPPING.nodeTypes.map((n) => n.name).sort()).toEqual(
      CANONICAL_SCHEMA.nodeTypes.map((n) => n.name).sort(),
    );
    expect(WIKIBASE_MAPPING.edgeTypes.map((e) => e.name).sort()).toEqual(
      CANONICAL_SCHEMA.edgeTypes.map((e) => e.name).sort(),
    );
  });

  it("is the drift gate: a schema element with no destination fails", () => {
    // This is the whole point of the artifact — the same discipline
    // `npm run check:contracts` applies to the generated bindings.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d as { nodeColumns: unknown }).nodeColumns =
            WIKIBASE_MAPPING.nodeColumns.filter((c) => c.column !== "lat");
        }),
      ),
    ).toThrow(/canonical node column lat has no destination/);

    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d as { edgeTypes: unknown }).edgeTypes =
            WIKIBASE_MAPPING.edgeTypes.filter((e) => e.name !== "cognate-with");
        }),
      ),
    ).toThrow(/canonical edge type cognate-with has no destination/);

    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d as { nodeTypes: unknown }).nodeTypes =
            WIKIBASE_MAPPING.nodeTypes.filter((n) => n.name !== "deity");
        }),
      ),
    ).toThrow(/canonical node type deity has no destination/);
  });

  it("rejects a destination whose property does not support the position", () => {
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const entry = d.nodeColumns.find((c) => c.column === "csid")!;
          (entry as { destination: string }).destination = "reference";
        }),
      ),
    ).toThrow(/writes csid in reference position/);
  });

  it("rejects an undeclared property and a duplicate property label", () => {
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const entry = d.nodeColumns.find((c) => c.column === "etymology")!;
          (entry as { property: string }).property = "not-a-property";
        }),
      ),
    ).toThrow(/names undeclared property not-a-property/);

    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const property = d.properties.find((p) => p.key === "etymology")!;
          (property as { label: string }).label = "confidence";
        }),
      ),
    ).toThrow(/duplicate property label confidence/);
  });

  it("keeps the rubric and the licence tiers unforked", () => {
    const confidence = itemClassGroup("confidence-class")!;
    expect(confidence.members.map((m) => m.key)).toEqual([
      ...CONFIDENCE_RUBRIC.order,
    ]);
    // The priors themselves are NOT copied — the rubric stays their one home.
    for (const member of confidence.members) {
      expect(member).not.toHaveProperty("prior");
    }

    const licences = itemClassGroup("licence-tier")!;
    for (const tier of EGRESS_POLICY.licensePolicy.storedTiers) {
      expect(licences.members.map((m) => m.key)).toContain(tier);
    }
    // license_gate.py's contained partition is present even though the egress
    // policy's storedTiers omits it: a tier with no item is unselectable.
    expect(licences.members.map((m) => m.key)).toContain("contained");

    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const group = d.itemClasses.find((g) => g.group === "confidence-class")!;
          (group as { members: unknown }).members = group.members.filter(
            (m) => m.key !== "qid-anchored",
          );
        }),
      ),
    ).toThrow(/confidence class qid-anchored has no class item/);
  });
});

describe("temporal and geographic scoping are qualifiers (121 US-1 AC-2)", () => {
  it("puts every scoping column in qualifier position", () => {
    const scoping = [
      ["time_start", "start-time"],
      ["time_end", "end-time"],
      ["time_start_iso", "start-time"],
      ["period", "applies-to-period"],
      ["lat", "coordinate-location"],
      ["lon", "coordinate-location"],
    ] as const;
    for (const [column, property] of scoping) {
      const entry = nodeColumnMapping(column)!;
      expect(entry.destination, `${column} destination`).toBe("qualifier");
      expect(entry.property, `${column} property`).toBe(property);
      expect(entry.qualifies).toBe("anchor-statement");
    }
    // `time_start` and `time_start_iso` deliberately share ONE property: two
    // temporal encodings on a statement is how a consumer filters on the wrong one.
    expect(nodeColumnMapping("time_start")!.property).toBe(
      nodeColumnMapping("time_start_iso")!.property,
    );
    // lat/lon are one snak, not two.
    expect(nodeColumnMapping("lat")!.jointWith).toEqual(["lon"]);
    expect(nodeColumnMapping("lon")!.jointWith).toEqual(["lat"]);

    for (const column of ["time_start", "time_end", "weight"] as const) {
      expect(edgeColumnMapping(column)!.destination).toBe("qualifier");
      expect(edgeColumnMapping(column)!.qualifies).toBe("self");
    }
  });

  it("gives node rows an anchor statement for the qualifiers to scope", () => {
    expect(WIKIBASE_MAPPING.anchorStatement.property).toBe("instance-of");
    const anchor = wikibaseProperty("instance-of")!;
    expect(anchor.datatype).toBe("wikibase-item");
    expect(nodeColumnMapping(":LABEL")!.destination).toBe("item-class");
    expect(nodeColumnMapping(":LABEL")!.property).toBe("instance-of");
  });

  it("declares a destination for range geometry even though no column feeds it yet", () => {
    const geometry = wikibaseProperty("range-geometry")!;
    expect(geometry.positions).toEqual(["qualifier"]);
    // `geo-shape` would need a Commons map-data page a local deployment has not got.
    expect(geometry.datatype).toBe("string");
    expect(
      WIKIBASE_MAPPING.knownLimitations.map((l) => l.id),
    ).toContain("geo-shape-datatype");
  });

  it("is demonstrated on a real corpus row (Hittite)", () => {
    const example = WIKIBASE_MAPPING.workedExamples.find(
      (e) => e.id === "temporal-and-geographic-qualifiers",
    ) as {
      lexicon: string;
      lexiconRowId: string;
      csid: string;
      sourceCells: Record<string, string>;
      statements: {
        property: string;
        role?: string;
        rank: string;
        qualifiers?: { property: string; fromColumns: string[] }[];
        reference?: { property: string }[];
      }[];
    };

    // The cells the example quotes are still the cells in the corpus.
    const row = lexiconRow("languages.tsv", example.lexiconRowId);
    for (const [column, value] of Object.entries(example.sourceCells)) {
      expect(row[column], `languages.tsv ${example.lexiconRowId}.${column}`).toBe(
        value,
      );
    }
    // A known QID *is* the identity (canonical-schema idScheme).
    expect(example.csid).toBe(`cs:language:${row.wikidata_qid}`);

    const anchor = example.statements.find((s) => s.role === "anchor-statement")!;
    expect(anchor.property).toBe(WIKIBASE_MAPPING.anchorStatement.property);
    expect(anchor.qualifiers!.map((q) => q.property).sort()).toEqual([
      "coordinate-location",
      "end-time",
      "start-time",
    ]);
    // Year precision is munged away from Wikibase's illegal `-00-00` form.
    const start = anchor.qualifiers!.find((q) => q.property === "start-time")!;
    expect(start.fromColumns).toEqual(["time_start"]);
    expect(row.time_origin).toBe("-1650");

    // The rank the example claims is the rank the rule computes.
    const tier = classifyTrustTier({
      wikidataQid: row.wikidata_qid,
      sourceUrl: row.source_url,
    });
    expect(tier).toBe("auto-admitted");
    expect(anchor.rank).toBe(wikibaseRankFor({ trustTier: tier }));

    // Provenance rides the statement, not the row.
    expect(anchor.reference!.map((r) => r.property)).toEqual(
      expect.arrayContaining([
        "stated-in",
        "reference-url",
        "retrieved",
        "confidence",
        "confidence-class",
        "licence",
        "licence-tier",
      ]),
    );
  });
});

describe("the provenance quartet is a reference block (121 US-1 AC-3)", () => {
  it("sends every provenance column to a reference snak", () => {
    for (const column of CANONICAL_SCHEMA.provenanceColumns.node) {
      expect(nodeColumnMapping(column)!.destination, column).toBe("reference");
    }
    for (const column of CANONICAL_SCHEMA.provenanceColumns.edge) {
      expect(edgeColumnMapping(column)!.destination, column).toBe("reference");
    }
    for (const key of WIKIBASE_MAPPING.provenance.referenceProperties) {
      expect(wikibaseProperty(key)!.positions).toContain("reference");
    }
  });

  it("gives the confidence-rubric priors a home without forking them", () => {
    const home = WIKIBASE_MAPPING.provenance.confidenceRubricHome;
    expect(home.valueProperty).toBe("confidence");
    expect(wikibaseProperty(home.classProperty)!.datatype).toBe("wikibase-item");
    expect(itemClassGroup(home.itemClassGroup)!.valueOf).toBe(home.classProperty);
    expect(nodeColumnMapping("confidence")!.property).toBe(home.valueProperty);
  });

  it("refuses an unreferenced statement rather than promoting it", () => {
    const policy = WIKIBASE_MAPPING.provenance.unreferencedStatementPolicy;
    expect(policy.policy).toBe("reject");
    expect(policy.notSilentlyPromoted).toMatch(/normal rank/);
    // Every provenance column is `required: true` in the schema, which is what
    // makes a reference-free statement a row defect rather than a weaker claim.
    for (const column of CANONICAL_SCHEMA.provenanceColumns.node) {
      expect(
        CANONICAL_SCHEMA.node.columns.find((c) => c.field === column)!.required,
        column,
      ).toBe(true);
    }
  });

  it("keeps the trust tier derived, and keeps its three inputs in the store", () => {
    expect(WIKIBASE_MAPPING.provenance.derivedTrustTier.storedAsProperty).toBe(
      false,
    );
    // classifyTrustTier reads source, wikidata_qid and source_url — all mapped.
    for (const column of ["source", "wikidata_qid", "source_url"] as const) {
      const entry = nodeColumnMapping(column)!;
      expect(entry.destination, column).not.toBe("not-modelled");
      expect(entry.alsoFeeds, column).toBe("rank");
    }
    expect(propertiesInPosition("reference").map((p) => p.key)).toContain(
      "stated-in",
    );
  });

  it("keeps learned inference OUT of the reference block", () => {
    // canonical-schema.json: `learned_probability` is deliberately NOT provenance.
    for (const entry of WIKIBASE_MAPPING.learnedInferenceColumns) {
      expect(entry.destination, entry.column).toBe("qualifier");
    }
    expect(CANONICAL_SCHEMA.learnedInference.distinctFrom).toBe("confidence");
  });
});

describe("competing claims are ranked (121 US-1 AC-4)", () => {
  it("assigns a base rank to every trust tier, and only those ranks exist", () => {
    expect(WIKIBASE_MAPPING.ranks.values).toEqual([...ALL_WIKIBASE_RANKS]);
    for (const tier of ALL_TRUST_TIERS) {
      const rank = WIKIBASE_MAPPING.ranks.baseRankByTrustTier[tier];
      expect(ALL_WIKIBASE_RANKS, tier).toContain(rank);
      expect(wikibaseRankFor({ trustTier: tier }), tier).toBe(rank);
    }
  });

  it("pins the tier → rank rule the document writes down", () => {
    expect(wikibaseRankFor({ trustTier: "curated" })).toBe("preferred");
    expect(wikibaseRankFor({ trustTier: "auto-admitted" })).toBe("normal");
    // Deliberately NOT deprecated: `deprecated` asserts a claim is wrong, and
    // unvetted / derived are not wrong. Dropping them from the truthy projection
    // would be data loss wearing a rank's clothes.
    expect(wikibaseRankFor({ trustTier: "quarantine" })).toBe("normal");
    expect(wikibaseRankFor({ trustTier: "inferred" })).toBe("normal");
    expect(WIKIBASE_MAPPING.ranks.trustTierRationale.quarantine).toMatch(
      /NOT deprecated/,
    );
  });

  it("deprecates only on an explicit supersession signal", () => {
    expect(
      wikibaseRankFor({ trustTier: "curated", superseded: true }),
    ).toBe("deprecated");
    // confidence 0.0 is the `stub-needs-curation` rubric class: a placeholder,
    // not a fact. Read from the rubric rather than hard-coded here.
    expect(CONFIDENCE_RUBRIC.classes["stub-needs-curation"].prior).toBe(0);
    expect(
      wikibaseRankFor({ trustTier: "auto-admitted", confidence: 0 }),
    ).toBe("deprecated");
    expect(
      wikibaseRankFor({ trustTier: "auto-admitted", confidence: 0.9 }),
    ).toBe("normal");
  });

  it("lets a source-recorded consensus outrank the tier", () => {
    expect(
      wikibaseRankFor({ trustTier: "quarantine", consensus: CONSENSUS_PREFERRED_FLOOR }),
    ).toBe("preferred");
    expect(
      wikibaseRankFor({
        trustTier: "curated",
        consensus: CONSENSUS_DEPRECATED_CEILING - 0.01,
      }),
    ).toBe("deprecated");
  });

  it("reproduces the four Indo-European homeland claims 120 measured", () => {
    const example = WIKIBASE_MAPPING.workedExamples.find(
      (e) => e.id === "competing-claims-by-rank",
    ) as {
      claims: { lexiconRowId: string; consensus: number; rank: string }[];
    };
    for (const claim of example.claims) {
      const row = lexiconRow("urheimat-hypotheses.tsv", claim.lexiconRowId);
      expect(Number(row.scholarly_consensus_level), claim.lexiconRowId).toBe(
        claim.consensus,
      );
      expect(
        wikibaseRankFor({ trustTier: "curated", consensus: claim.consensus }),
        claim.lexiconRowId,
      ).toBe(claim.rank);
    }
    // Exactly one truthy answer; two deprecated claims still addressable —
    // the DECISION-D4B-STORE-OUTCOME.md §3 result, now a rule rather than a script.
    const ranks = example.claims.map((c) => c.rank);
    expect(ranks.filter((r) => r === "preferred")).toHaveLength(1);
    expect(ranks.filter((r) => r === "deprecated")).toHaveLength(2);
  });

  it("names the tier form the rank rule reads, and why it is not the full one", () => {
    // The canonical export stamps source = "pinakes" on every row, so the full
    // form would classify the entire corpus `curated` and rank would say nothing.
    expect(
      classifyTrustTier({
        source: "pinakes",
        wikidataQid: "Q35668",
        sourceUrl: "http://www.wikidata.org/entity/Q35668",
      }),
    ).toBe("curated");
    expect(WIKIBASE_MAPPING.ranks.trustTierInput.form).toBe("readiness");
    expect(
      WIKIBASE_MAPPING.knownLimitations.map((l) => l.id),
    ).toContain("export-stamps-one-acquisition-source");
  });
});

describe("the property registry a bootstrap creates (121 US-1)", () => {
  it("carries one relation property per canonical edge type, item-valued", () => {
    for (const edge of CANONICAL_SCHEMA.edgeTypes) {
      const property = propertyForEdgeToken(edge.type);
      expect(property, edge.type).toBeDefined();
      expect(property!.datatype).toBe("wikibase-item");
      expect(property!.positions).toEqual(["statement"]);
    }
    // `derived_from_csid` reuses the DERIVED_FROM relation property rather than
    // minting a parallel one for the same relation.
    expect(nodeColumnMapping("derived_from_csid")!.property).toBe("derived-from");
    expect(propertyForEdgeToken("DERIVED_FROM")!.key).toBe("derived-from");
  });

  it("selects the edge property per row rather than pinning one", () => {
    const type = edgeColumnMapping(":TYPE")!;
    expect(type.destination).toBe("statement");
    expect(type.propertySource).toBe("edge-type");
    expect(type.property).toBeUndefined();
    for (const column of [":START_ID", ":END_ID"] as const) {
      expect(edgeColumnMapping(column)!.destination).toBe("structural");
    }
  });

  it("keeps the statement identity of duplicate lexicon rows", () => {
    // DECISION-D4B-STORE-OUTCOME.md §3: cultural-lineages.tsv holds lc-001 and
    // lc-077 for the same English INFLUENCED_BY French pair.
    const entry = edgeColumnMapping("pinakes_id")!;
    expect(entry.destination).toBe("qualifier");
    expect(entry.property).toBe("pinakes-id");
    expect(wikibaseProperty("pinakes-id")!.positions).toEqual([
      "statement",
      "qualifier",
    ]);
  });

  it("keeps the csid a statement, because the entity id is minted by the store", () => {
    expect(WIKIBASE_MAPPING.identity.entityIdIsMinted).toBe(true);
    expect(WIKIBASE_MAPPING.identity.csidProperty).toBe("csid");
    expect(nodeColumnMapping("csid")!.destination).toBe("statement");
    expect(WIKIBASE_MAPPING.identity.invariant).toMatch(/corpus migration/);
  });

  it("gives every property a rationale and every limitation a workaround", () => {
    for (const property of WIKIBASE_MAPPING.properties) {
      expect(property.rationale.length, property.key).toBeGreaterThan(0);
    }
    expect(WIKIBASE_MAPPING.knownLimitations.length).toBeGreaterThan(0);
    for (const limitation of WIKIBASE_MAPPING.knownLimitations) {
      expect(limitation.workaround.length, limitation.id).toBeGreaterThan(0);
    }
  });
});

describe("csid identity survives the migration (121 US-2 AC-1)", () => {
  const resolution = WIKIBASE_MAPPING.identity.resolution;

  it("keeps both keys as external-id statements on the entity", () => {
    for (const key of [
      WIKIBASE_MAPPING.identity.csidProperty,
      WIKIBASE_MAPPING.identity.qidAnchorProperty,
    ]) {
      const declared = wikibaseProperty(key)!;
      expect(declared.datatype, key).toBe("external-id");
      expect(declared.positions, key).toContain("statement");
    }
    // The entity id stays the store's, so resolution stays a query.
    expect(WIKIBASE_MAPPING.identity.entityIdIsMinted).toBe(true);
    expect(
      WIKIBASE_MAPPING.knownLimitations.map((l) => l.id),
    ).toContain("entity-id-not-csid");
  });

  it("places all three csid minting paths, including the QID-free one", () => {
    expect(resolution.mintingPaths.map((p) => p.path)).toEqual([
      "qid-anchored",
      "alias-anchored",
      "name-anchored",
    ]);
    const alias = resolution.mintingPaths.find((p) => p.path === "alias-anchored")!;
    // The alias-minted rows are the majority; a QID-keyed migration would lose them.
    expect(alias.nodeRows).toBeGreaterThan(
      resolution.mintingPaths.find((p) => p.path === "qid-anchored")!.nodeRows,
    );
    expect(resolution.query.endsWith(".rq")).toBe(true);
  });

  it("gives identity statements the anchor statement's reference block", () => {
    // Otherwise the no-unreferenced-statement rule would exclude them, and a
    // permissive-core export would carry facts unresolvable by their own key.
    expect(resolution.referenceRule).toContain("SAME reference block");
    const example = WIKIBASE_MAPPING.workedExamples.find(
      (e) => e.id === "temporal-and-geographic-qualifiers",
    ) as unknown as {
      statements: { role?: string; reference?: unknown }[];
    };
    for (const statement of example.statements) {
      if (statement.role === "identity" || statement.role === "identity-anchor") {
        expect(statement.reference).toBe("same-as-anchor-statement");
      }
    }
  });

  it("is the drift gate: dropping a minting path fails", () => {
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.identity.resolution as { mintingPaths: unknown[] }).mintingPaths =
            draft.identity.resolution.mintingPaths.filter(
              (p) => p.path !== "name-anchored",
            );
        }),
      ),
    ).toThrow(/name-anchored csid minting path/);
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.identity.resolution as { query: string }).query =
            "an inline query string";
        }),
      ),
    ).toThrow(/not a committed .rq fixture/);
  });
});

describe("the licence tier is a first-class statement attribute (121 US-2 AC-2)", () => {
  const licence = WIKIBASE_MAPPING.licenceModel;

  it("carries the 117 tier as an item drawn from the stored-tier vocabulary", () => {
    const tierProperty = wikibaseProperty(licence.tierProperty)!;
    expect(tierProperty.datatype).toBe("wikibase-item");
    expect(tierProperty.positions).toContain(licence.position);
    const group = itemClassGroup(licence.itemClassGroup)!;
    expect(group.valueOf).toBe(licence.tierProperty);
    for (const tier of EGRESS_POLICY.licensePolicy.storedTiers) {
      expect(group.members.some((m) => m.key === tier), tier).toBe(true);
    }
    // The SPDX id rides along, so the tier can be audited against its input.
    expect(wikibaseProperty(licence.spdxProperty)!.positions).toContain(licence.position);
  });

  it("partitions every stored tier exactly once", () => {
    const group = itemClassGroup(licence.itemClassGroup)!;
    const placed = Object.values(licence.partitions).flatMap((p) => p.tiers);
    expect([...placed].sort()).toEqual(group.members.map((m) => m.key).sort());
    for (const member of group.members) {
      expect(licencePartitionFor(member.key), member.key).toBeDefined();
    }
    expect(licence.partitions["permissive-core"].tiers).toContain("core");
    expect(licence.partitions["restricted"].tiers).toEqual([
      "share-alike",
      "non-commercial",
    ]);
    // Withheld tiers are an admission decision, so they get no redistribution query.
    expect(licence.partitions["withheld"].query).toBeNull();
    for (const name of ["permissive-core", "restricted"]) {
      expect(licence.partitions[name].query, name).toMatch(
        /^contracts\/wikibase-queries\/.+\.rq$/,
      );
    }
  });

  it("resolves a statement's tier from its least restrictive reference", () => {
    // A licence belongs to the source, so a claim with two sources has two.
    expect(licence.position).toBe("reference");
    expect(licence.restrictivenessOrder[0]).toBe("unstamped");
    expect(licence.restrictivenessOrder.at(-1)).toBe("contained");
    expect(effectiveLicenceTier(["non-commercial", "core"])).toBe("core");
    expect(licencePartitionFor(effectiveLicenceTier(["non-commercial", "core"])!)).toBe(
      "permissive-core",
    );
    expect(licencePartitionFor(effectiveLicenceTier(["non-commercial"])!)).toBe(
      "restricted",
    );
    expect(() => effectiveLicenceTier(["invented-tier"])).toThrow(/unknown licence tier/);
  });

  it("is the drift gate: an unplaced, doubly-placed or unordered tier fails", () => {
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.licenceModel.partitions["restricted"] as { tiers: string[] }).tiers = [
            "share-alike",
          ];
        }),
      ),
    ).toThrow(/licence tier non-commercial is in no partition/);
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.licenceModel.partitions["withheld"] as { tiers: string[] }).tiers = [
            "unknown",
            "contained",
            "core",
          ];
        }),
      ),
    ).toThrow(/licence tier core is in more than one partition/);
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.licenceModel as { restrictivenessOrder: string[] }).restrictivenessOrder =
            ["core", "share-alike"];
        }),
      ),
    ).toThrow(/restrictivenessOrder is not total/);
  });
});

describe("what downstream must and must not change (121 US-2 AC-3)", () => {
  const downstream = WIKIBASE_MAPPING.downstreamContract;

  it("names every consumer of the shared id-space", () => {
    for (const consumer of ["lugh corpus export", "insimul pack", "KGP grounding packs"]) {
      expect(downstreamConsumer(consumer), consumer).toBeDefined();
    }
    for (const consumer of downstream.consumers) {
      // A real, resolvable artifact — a consumer named without one is a promise
      // nobody can check.
      expect(
        existsSync(resolve(process.cwd(), consumer.artifact)),
        consumer.artifact,
      ).toBe(true);
      expect(consumer.mustNotChange.length).toBeGreaterThan(0);
      expect(consumer.mustChange.length).toBeGreaterThan(0);
    }
  });

  it("states the cs: id-space is shared data, not a refactor surface", () => {
    expect(downstream.invariant).toMatch(/corpus migration, not a refactor/);
    expect(downstream.mustNotChange.join(" ")).toContain("cs:<type>:<local>");
    // And that the store's own ids are not a key anyone may adopt.
    expect(downstream.mustNotAdopt.join(" ")).toMatch(/Q<n>/);
    expect(downstream.mustNotAdopt.join(" ")).toMatch(/P<n>/);
  });

  it("is the drift gate: a consumer that states only half fails", () => {
    expect(() =>
      assertValidWikibaseMapping(
        mutated((draft) => {
          (draft.downstreamContract.consumers[0] as { mustChange: string[] }).mustChange =
            [];
        }),
      ),
    ).toThrow(/does not state both what must change and what must not/);
  });
});

describe("the model is proved on a hard slice (121 US-3)", () => {
  const slice = WIKIBASE_MAPPING.hardSlice;

  it("covers the four shapes the TSV schema handles worst", () => {
    expect(slice.cases.map((c) => c.key)).toEqual([
      "competing-classifications",
      "temporal-and-geographic-qualifiers",
      "cross-domain-lineage",
      "share-alike-statement",
    ]);
    for (const entry of slice.cases) {
      expect(entry.criterion.length, entry.key).toBeGreaterThan(0);
      expect(entry.whyHard.length, entry.key).toBeGreaterThan(0);
      for (const query of entry.queries) {
        expect(query.reading.length, query.query).toBeGreaterThan(0);
      }
    }
  });

  it("runs only committed fixtures, and every referenced fixture exists", () => {
    for (const path of referencedQueries()) {
      expect(existsSync(resolve(process.cwd(), path)), path).toBe(true);
    }
    // The queries the four cases run are a superset of the two licence-partition ones,
    // so the share-alike case is proved by the SAME text US-2 committed, not a variant.
    const caseQueries = new Set(
      slice.cases.flatMap((c) => c.queries.map((q) => q.query)),
    );
    for (const partition of Object.values(WIKIBASE_MAPPING.licenceModel.partitions)) {
      if (partition.query !== null) expect(caseQueries).toContain(partition.query);
    }
  });

  it("declares ranks the rank rule actually produces", () => {
    for (const edge of slice.corpusEdges) {
      expect(wikibaseRankFor(edge.rankInputs), edge.id).toBe(edge.rank);
    }
    for (const statement of slice.syntheticStatements) {
      if (statement.attachesTo !== undefined) continue;
      expect(wikibaseRankFor(statement.rankInputs!), statement.id).toBe(statement.rank);
    }
    // Two competing classifications of one subject, at two different ranks — which is
    // the case `languages.tsv` cannot hold at all, since it has one `family_id` column.
    const competing = [
      ...slice.corpusEdges.filter((e) => e.property === "descended-from"),
      ...slice.syntheticStatements.filter((s) => s.property === "descended-from"),
    ];
    expect(competing).toHaveLength(2);
    expect(new Set(competing.map((s) => s.rank)).size).toBe(2);
  });

  it("quotes the corpus, and the cells it quotes are still the corpus's", () => {
    // The temporal + geographic case, pinned to languages.tsv the way workedExamples[0]
    // is: quote the cells, then re-read the TSV and compare, so it cannot rot silently.
    const hittite = lexiconRow("languages.tsv", "hit");
    const qualified = hardSliceCase("temporal-and-geographic-qualifiers")!;
    expect(qualified.subject).toBe("cs:language:Q35668");
    expect(hittite.wikidata_qid).toBe("Q35668");
    const expectations = qualified.queries[0].expect.contains!;
    const cell = (name: string) =>
      expectations.find((e) => e.var === name)!.value!;
    expect(cell("start")).toContain(hittite.time_origin);
    expect(cell("end")).toContain(hittite.time_end);
    expect(cell("location")).toContain(Number(hittite.longitude).toFixed(6));
    expect(cell("location")).toContain(Number(hittite.latitude).toFixed(6));

    // The cross-domain lineage edge, pinned to cultural-lineages.tsv.
    const lineage = slice.corpusEdges.find((e) => e.pinakesId === "cl-072")!;
    const row = lexiconRow("cultural-lineages.tsv", "cl-072");
    const lineageCase = hardSliceCase("cross-domain-lineage")!;
    const lineageCells = lineageCase.queries[0].expect.contains!;
    expect(lineageCase.queries[0].bindings.pinakesId).toBe(row.id);
    // The row runs from the giver, Sumer; the edge from the taker, Elam
    expect([row.source_id, row.target_id]).toEqual(["sumer", "elam"]);
    expect([lineage.start, lineage.end]).toEqual(["cs:culture:Q128904", "cs:archaeological-culture:Q35355"]);
    expect(lineageCells.find((e) => e.var === "start")!.value).toContain(row.time_start);
    expect(lineageCells.find((e) => e.var === "end")!.value).toContain(row.time_end);
    // Cross-domain means the endpoints are of DIFFERENT canonical node types.
    expect(hardSliceEntity(lineage.start)!.nodeType).not.toBe(
      hardSliceEntity(lineage.end)!.nodeType,
    );
  });

  it("marks as synthetic exactly what the corpus cannot supply", () => {
    // The corpus has no share-alike row (licenceModel.corpusNote), so the restricted
    // case has to be constructed — and it says so rather than passing itself off as data.
    expect(WIKIBASE_MAPPING.knownLimitations.map((l) => l.id)).toContain(
      "no-share-alike-rows-to-test-against",
    );
    for (const statement of slice.syntheticStatements) {
      expect(statement.origin).toBe("synthetic");
      expect(statement.reference.referenceUrl).toMatch(/^https:\/\//);
      expect(statement.rationale.length, statement.id).toBeGreaterThan(0);
    }
    const synthetic = slice.entities.filter((e) => e.origin === "synthetic");
    expect(synthetic).toHaveLength(1);
    // A synthetic csid still follows the corpus's own minting path, so it cannot squat
    // an id a future acquisition would mint differently.
    expect(synthetic[0].csid).toBe(`cs:${synthetic[0].nodeType}:altaic`);
    expect(slice.syntheticPolicy).toMatch(/NEVER back to the TSVs/);
  });

  it("records what instantiating it could not express", () => {
    const ids = WIKIBASE_MAPPING.knownLimitations.map((l) => l.id);
    for (const id of [
      "qualifier-coordinate-has-no-value-node",
      "wkt-literal-is-normalised-on-read",
      "supersession-has-no-stored-column",
      "no-corpus-claim-reaches-preferred",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("bootstraps the ontology from this document, with its own prior property", () => {
    const bootstrap = WIKIBASE_MAPPING.bootstrap;
    expect(bootstrap.script).toBe("infra/wikibase-bootstrap-ontology.py");
    const prior = wikibaseProperty(bootstrap.confidencePriors.property)!;
    expect(prior.datatype).toBe("quantity");
    expect(prior.positions).toEqual(["statement"]);
    expect(bootstrap.equivalence.rule).toMatch(/must NOT produce the same ids/);
  });

  it("fails on a hard slice that has drifted from the model", () => {
    // An entity of a node type with no class item cannot be created at all.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d.hardSlice.entities as { nodeType: string }[])[0].nodeType = "starship";
        }),
      ),
    ).toThrow(/has no class item/);

    // A declared rank the rank rule does not produce would demonstrate a model this
    // document does not describe.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d.hardSlice.corpusEdges as { rank: string }[])[0].rank = "preferred";
        }),
      ),
    ).toThrow(/the rank rule yields/);

    // A statement pointing at an entity the slice does not load.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const statement = (d.hardSlice.syntheticStatements as { value?: string }[]).find(
            (s) => s.value !== undefined,
          )!;
          statement.value = "cs:language:Q999999";
        }),
      ),
    ).toThrow(/which the slice does not load/);

    // A query that is not a committed fixture.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d.hardSlice.cases[0].queries as { query: string }[])[0].query =
            "build/scratch/one-off.rq";
        }),
      ),
    ).toThrow(/is not a committed fixture/);

    // An expectation naming a class item no group declares.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const query = d.hardSlice.cases[1].queries[0] as {
            expect: { contains: { var: string; item?: string; value?: string }[] };
          };
          query.expect.contains = [{ var: "class", item: "node-type:starship" }];
        }),
      ),
    ).toThrow(/unknown class item/);

    // A prior written with a property that is not a statement property at all.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          (d.bootstrap.confidencePriors as { property: string }).property = "confidence";
        }),
      ),
    ).toThrow(/not a declared statement property/);

    // …and, once someone widens `confidence` to statement position, the prior still
    // must not ride on it: one property would then mean both "how confident is this
    // claim" and "what is this class's prior", and a reader could not tell which.
    expect(() =>
      assertValidWikibaseMapping(
        mutated((d) => {
          const confidence = d.properties.find((p) => p.key === "confidence") as {
            positions: string[];
          };
          confidence.positions = ["reference", "statement"];
          (d.bootstrap.confidencePriors as { property: string }).property = "confidence";
        }),
      ),
    ).toThrow(/must not reuse the statement confidence property/);
  });
});
