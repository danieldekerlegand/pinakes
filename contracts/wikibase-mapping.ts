/**
 * canonical schema → Wikibase statement model (chief/121, D4(b) step 2 of 5).
 *
 * The machine-readable source of truth is {@link ./wikibase-mapping.json}. This module
 * imports it, pins its shape, and exposes the accessors the bootstrap / import /
 * round-trip code (chief/121 US-2..US-3, chief/122) builds on.
 *
 * What the mapping is FOR. Wikibase's value over the TSV is that statements,
 * qualifiers, references and ranks are primitives; realising it means deciding, for
 * every element of `contracts/canonical-schema.json`, whether it becomes an item class,
 * a statement property, a qualifier, a reference snak, or the statement's rank. Getting
 * that wrong buries the benefit under a column-for-column transliteration — a flat
 * property per column, with scoping and provenance still reconstructed by every reader.
 *
 * The drift discipline. {@link assertValidWikibaseMapping} fails when a canonical node
 * type, edge type or column has NO destination, when a destination names a property the
 * registry does not declare, or when a property is used in a position it does not
 * support. That is the same gate `npm run check:contracts` applies to the generated
 * bindings, in the one direction that matters here: the mapping cannot silently fall
 * behind a schema change.
 *
 * This module is a leaf apart from the two contracts it is a mapping OF and the two
 * vocabularies it must not fork ({@link ./canonical-schema}, {@link ./confidence-rubric},
 * {@link ./egress-policy}, {@link ./trust-tier}). Nothing in `contracts/` imports it.
 */
import wikibaseMappingJson from "./wikibase-mapping.json";
import {
  CANONICAL_SCHEMA,
  edgeTypeByName,
  nodeTypeByName,
} from "./canonical-schema.ts";
import { CONFIDENCE_RUBRIC } from "./confidence-rubric.ts";
import { EGRESS_POLICY } from "./egress-policy.ts";
import type { TrustTier } from "./trust-tier.ts";

/** Where one canonical schema element lands in the Wikibase data model. */
export type WikibaseDestination =
  | "term"
  | "item-class"
  | "statement"
  | "qualifier"
  | "reference"
  | "structural"
  | "not-modelled";

/** The Wikibase term slots a `term` destination may occupy. */
export type WikibaseTermSlot =
  | "label"
  | "description"
  | "aliases"
  | "term-language";

/** The snak positions a declared property may be written in. */
export type WikibasePosition = "statement" | "qualifier" | "reference";

/** Wikibase statement ranks, best to worst. */
export type WikibaseRank = "preferred" | "normal" | "deprecated";

/** Every rank, in truthy-projection precedence order. */
export const ALL_WIKIBASE_RANKS: readonly WikibaseRank[] = [
  "preferred",
  "normal",
  "deprecated",
] as const;

/** One declared property in the ontology registry. */
export interface WikibaseProperty {
  /** Stable key the mapping refers to the property by (never a `P<n>`, which a deployment mints). */
  readonly key: string;
  /** The English label a bootstrap creates/reuses the property under. */
  readonly label: string;
  /** Wikibase datatype (`external-id`, `wikibase-item`, `time`, …). */
  readonly datatype: string;
  /** Snak positions this property may legitimately be written in. */
  readonly positions: readonly WikibasePosition[];
  readonly role: string;
  readonly rationale: string;
  /** Set on the 21 relation properties: the canonical edge type name. */
  readonly edgeType?: string;
  /** Set on the 21 relation properties: the canonical `:TYPE` token. */
  readonly edgeToken?: string;
}

/** One member of an item-class group (a class item a bootstrap creates). */
export interface WikibaseItemClass {
  readonly key: string;
  readonly label: string;
  readonly description: string;
}

/** A family of class items created together and used as the value of one property. */
export interface WikibaseItemClassGroup {
  readonly group: string;
  readonly labelPattern: string;
  /** Registry key of the property whose values are drawn from this group. */
  readonly valueOf: string;
  readonly keysFrom: string;
  readonly rationale: string;
  readonly members: readonly WikibaseItemClass[];
}

/** One canonical column's destination. Exactly one property selector is set. */
export interface WikibaseColumnMapping {
  /** The canonical column `field` name. */
  readonly column: string;
  readonly destination: WikibaseDestination;
  /** Registry key of the property that carries it. */
  readonly property?: string;
  /** Set instead of `property` when the property is chosen per row (the edge `:TYPE`). */
  readonly propertySource?: "edge-type";
  /** Set on `term` destinations. */
  readonly term?: WikibaseTermSlot;
  /** Set on `item-class` destinations: which group the value item comes from. */
  readonly itemClassGroup?: string;
  /** Which statement a qualifier hangs on — the node's anchor statement, or the row's own. */
  readonly qualifies?: "anchor-statement" | "self";
  /** Columns written together into one snak (`lat` + `lon`). */
  readonly jointWith?: readonly string[];
  /** A secondary role: the column is also an input to the rank rule. */
  readonly alsoFeeds?: "rank";
  /** Required when `destination` is `not-modelled`. */
  readonly reason?: string;
  readonly rationale: string;
}

/** A canonical node type's destination (always a class item). */
export interface WikibaseNodeTypeMapping {
  readonly name: string;
  readonly destination: "item-class";
  readonly itemClassGroup: string;
  readonly itemClassKey: string;
}

/** A canonical edge type's destination (always a statement property). */
export interface WikibaseEdgeTypeMapping {
  readonly name: string;
  readonly destination: "statement";
  /** Registry key of the relation property. */
  readonly property: string;
  readonly edgeToken: string;
}

/** One of the three deterministic csid minting paths (`idScheme`). */
export interface WikibaseMintingPath {
  readonly path: "qid-anchored" | "alias-anchored" | "name-anchored";
  readonly localPart: string;
  readonly example: string;
  /** Node rows in `data/source/lexicons` taking this path; re-measured by the harness test. */
  readonly nodeRows: number;
  readonly rule: string;
}

/** How a csid and a QID resolve to an entity, and how that stays stable (121 US-2). */
export interface WikibaseIdentityResolution {
  /** The committed SPARQL fixture that resolves either key. */
  readonly query: string;
  readonly byCsid: string;
  readonly byQid: string;
  readonly referenceRule: string;
  readonly qidScope: {
    readonly rule: string;
    readonly measured: string;
    readonly resolverBehaviour: string;
    readonly pinnedBy: string;
  };
  readonly entityMap: {
    readonly artifact: string;
    readonly producedBy: string;
    readonly rule: string;
    readonly recoverable: string;
  };
  readonly mintingPaths: readonly WikibaseMintingPath[];
  readonly harness: {
    readonly module: string;
    readonly test: string;
    readonly claim: string;
    readonly coverage: string;
  };
}

/** One redistribution partition over the stored licence tiers. */
export interface WikibaseLicencePartition {
  readonly tiers: readonly string[];
  /** The committed query that selects it, or `null` when the partition is never published. */
  readonly query: string | null;
  readonly meaning: string;
  readonly selects: string | null;
}

/** The 117 licence tier as a queryable attribute of a statement (121 US-2). */
export interface WikibaseLicenceModel {
  readonly origin: string;
  readonly spdxProperty: string;
  readonly tierProperty: string;
  readonly itemClassGroup: string;
  readonly position: WikibasePosition;
  readonly positionRationale: string;
  /** Least to most restrictive; total over the licence-tier class group. */
  readonly restrictivenessOrder: readonly string[];
  readonly restrictivenessNote: string;
  readonly statementTierRule: string;
  readonly containment: string;
  readonly partitions: Readonly<Record<string, WikibaseLicencePartition>>;
  readonly corpusNote: string;
}

/** What one downstream consumer must change, and what it must not (121 US-2). */
export interface WikibaseDownstreamConsumer {
  readonly consumer: string;
  /** A repo path or document the consumer is defined by. */
  readonly artifact: string;
  readonly mustNotChange: readonly string[];
  readonly mustChange: readonly string[];
  readonly rationale: string;
}

/** The obligations this migration places on everything that reads the corpus. */
export interface WikibaseDownstreamContract {
  readonly invariant: string;
  readonly mustNotChange: readonly string[];
  readonly mustNotAdopt: readonly string[];
  readonly consumers: readonly WikibaseDownstreamConsumer[];
}

/** How the provenance quartet, the rubric and the unreferenced case are modelled. */
export interface WikibaseProvenanceModel {
  readonly quartet: readonly string[];
  readonly referenceProperties: readonly string[];
  readonly rule: string;
  readonly confidenceRubricHome: {
    readonly valueProperty: string;
    readonly classProperty: string;
    readonly itemClassGroup: string;
    readonly rule: string;
    readonly rationale: string;
  };
  readonly unreferencedStatementPolicy: {
    readonly policy: "reject";
    readonly rule: string;
    readonly notSilentlyPromoted: string;
    readonly structuralRows: string;
    readonly enforcedBy: string;
  };
  readonly derivedTrustTier: {
    readonly storedAsProperty: false;
    readonly rule: string;
  };
}

/** The rank model: how a competing claim is ranked, and from what. */
export interface WikibaseRankModel {
  readonly values: readonly WikibaseRank[];
  readonly rule: readonly Readonly<Record<string, unknown>>[];
  readonly baseRankByTrustTier: Readonly<Record<TrustTier, WikibaseRank>>;
  readonly trustTierInput: {
    readonly form: "readiness";
    readonly rule: string;
    readonly rationale: string;
    readonly consequence: string;
  };
  readonly trustTierRationale: Readonly<Record<TrustTier, string>>;
  readonly groupInvariant: string;
  readonly truthyProjection: string;
}

/** How the scripted bootstrap creates the ontology, and what reproducible means (121 US-3). */
export interface WikibaseBootstrap {
  /** The script that derives the ontology from this document. */
  readonly script: string;
  /** Where it writes the deployment's id map. */
  readonly artifact: string;
  readonly runner: string;
  readonly rule: string;
  readonly resolution: string;
  readonly idempotence: string;
  readonly equivalence: {
    readonly rule: string;
    readonly fingerprint: string;
    readonly computedFrom: string;
    readonly pinnedBy: string;
  };
  readonly confidencePriors: {
    readonly source: string;
    /** Registry key of the property the prior is written with. */
    readonly property: string;
    readonly rule: string;
  };
  readonly descriptionLimit: number;
  readonly descriptionLimitNote: string;
}

/** One expectation a hard-slice query's result set has to satisfy. */
export interface WikibaseQueryExpectation {
  /** Exact row count, when the case pins one. */
  readonly rows?: number;
  /** Variable → the number of distinct bindings it must take. */
  readonly distinct?: Readonly<Record<string, number>>;
  /** Each must appear in at least one row. `item` names an item-class member. */
  readonly contains?: readonly {
    readonly var: string;
    readonly value?: string;
    readonly item?: string;
  }[];
  /** Each must appear in no row. */
  readonly excludes?: readonly {
    readonly var: string;
    readonly value?: string;
    readonly item?: string;
  }[];
}

/** One committed query run against the instantiated slice, with what it must return. */
export interface WikibaseHardSliceQuery {
  /** Repo-relative path of the committed `.rq` fixture. */
  readonly query: string;
  /** `{{V:…}}` bindings the fixture is rendered with. */
  readonly bindings: Readonly<Record<string, string>>;
  readonly expect: WikibaseQueryExpectation;
  readonly reading: string;
}

/** One of the four shapes the TSV schema handles worst. */
export interface WikibaseHardSliceCase {
  readonly key: string;
  /** The US-3 acceptance criterion this case is. */
  readonly criterion: string;
  readonly whyHard: string;
  readonly subject: string;
  readonly queries: readonly WikibaseHardSliceQuery[];
}

/** An entity the slice needs; `synthetic` ones are not corpus rows. */
export interface WikibaseHardSliceEntity {
  readonly csid: string;
  readonly origin: "corpus" | "synthetic";
  readonly nodeType: string;
  readonly label?: string;
  readonly description?: string;
  readonly note: string;
}

/** A canonical edge written as a ranked statement, with the rank rule that produced it. */
export interface WikibaseHardSliceEdge {
  readonly id: string;
  readonly origin: "corpus";
  readonly start: string;
  readonly end: string;
  readonly edgeToken: string;
  readonly property: string;
  readonly pinakesId?: string;
  readonly rank: WikibaseRank;
  readonly rankInputs: WikibaseRankInput;
  readonly rankRule: string;
  readonly note: string;
}

/** A statement (or extra reference block) the corpus provably cannot supply. */
export interface WikibaseHardSliceSyntheticStatement {
  readonly id: string;
  readonly origin: "synthetic";
  /** Set when the entry adds a reference block to an existing statement instead. */
  readonly attachesTo?: string;
  readonly subject?: string;
  readonly property?: string;
  readonly value?: string;
  readonly rank?: WikibaseRank;
  readonly rankInputs?: WikibaseRankInput;
  readonly rankRule?: string;
  readonly reference: {
    readonly statedIn: string;
    readonly referenceUrl: string;
    readonly licence: string;
    readonly licenceTier: string;
    readonly confidenceClass: string;
  };
  readonly rationale: string;
}

/** The hard slice the model is validated on before the bulk import (121 US-3). */
export interface WikibaseHardSlice {
  readonly purpose: string;
  readonly runner: string;
  readonly bootstrapScript: string;
  readonly loadScript: string;
  readonly artifact: string;
  readonly corpusSource: string;
  readonly syntheticPolicy: string;
  readonly expectationVocabulary: Readonly<Record<string, string>>;
  readonly entities: readonly WikibaseHardSliceEntity[];
  readonly corpusEdges: readonly WikibaseHardSliceEdge[];
  readonly syntheticStatements: readonly WikibaseHardSliceSyntheticStatement[];
  readonly cases: readonly WikibaseHardSliceCase[];
}

/** Something the model cannot express, with the workaround, recorded here not in 122. */
export interface WikibaseKnownLimitation {
  readonly id: string;
  readonly limitation: string;
  readonly workaround: string;
}

/** The whole mapping document. */
export interface WikibaseMapping {
  readonly version: string;
  readonly title: string;
  readonly description: string;
  /** The `contracts/canonical-schema.json` version this mapping was designed against. */
  readonly canonicalSchemaVersion: string;
  readonly destinations: Readonly<Record<string, string>>;
  readonly anchorStatement: {
    readonly property: string;
    readonly rule: string;
    readonly rationale: string;
    readonly consequence: string;
  };
  readonly identity: {
    readonly primaryKey: string;
    readonly csidProperty: string;
    readonly qidAnchorProperty: string;
    readonly entityIdIsMinted: boolean;
    readonly rule: string;
    readonly invariant: string;
    readonly resolution: WikibaseIdentityResolution;
  };
  readonly licenceModel: WikibaseLicenceModel;
  readonly downstreamContract: WikibaseDownstreamContract;
  readonly bootstrap: WikibaseBootstrap;
  readonly hardSlice: WikibaseHardSlice;
  readonly nodeColumns: readonly WikibaseColumnMapping[];
  readonly edgeColumns: readonly WikibaseColumnMapping[];
  readonly learnedInferenceColumns: readonly WikibaseColumnMapping[];
  readonly nodeTypes: readonly WikibaseNodeTypeMapping[];
  readonly edgeTypes: readonly WikibaseEdgeTypeMapping[];
  readonly properties: readonly WikibaseProperty[];
  readonly itemClasses: readonly WikibaseItemClassGroup[];
  readonly provenance: WikibaseProvenanceModel;
  readonly ranks: WikibaseRankModel;
  readonly knownLimitations: readonly WikibaseKnownLimitation[];
  readonly workedExamples: readonly Readonly<Record<string, unknown>>[];
}

/**
 * The mapping. String cells widen to `string` on JSON import so the literal-union
 * fields cannot be narrowed by `satisfies`; structural drift still breaks
 * `npm run check`, and enum-level drift is caught by {@link assertValidWikibaseMapping}.
 */
export const WIKIBASE_MAPPING = wikibaseMappingJson as unknown as WikibaseMapping;

const DESTINATIONS: ReadonlySet<string> = new Set([
  "term",
  "item-class",
  "statement",
  "qualifier",
  "reference",
  "structural",
  "not-modelled",
]);

const TERM_SLOTS: ReadonlySet<string> = new Set([
  "label",
  "description",
  "aliases",
  "term-language",
]);

const POSITIONS: ReadonlySet<string> = new Set([
  "statement",
  "qualifier",
  "reference",
]);

/** The snak position a destination writes into, or `null` when it writes no snak. */
function positionFor(destination: WikibaseDestination): WikibasePosition | null {
  if (destination === "statement" || destination === "item-class") return "statement";
  if (destination === "qualifier") return "qualifier";
  if (destination === "reference") return "reference";
  return null;
}

/** Look up a declared property by its registry key. */
export function wikibaseProperty(key: string): WikibaseProperty | undefined {
  return WIKIBASE_MAPPING.properties.find((p) => p.key === key);
}

/** Look up an item-class group by name. */
export function itemClassGroup(
  group: string,
): WikibaseItemClassGroup | undefined {
  return WIKIBASE_MAPPING.itemClasses.find((g) => g.group === group);
}

/** The relation property that carries a canonical edge `:TYPE` token. */
export function propertyForEdgeToken(
  token: string,
): WikibaseProperty | undefined {
  return WIKIBASE_MAPPING.properties.find((p) => p.edgeToken === token);
}

/** Every declared property that may be written in `position`. */
export function propertiesInPosition(
  position: WikibasePosition,
): WikibaseProperty[] {
  return WIKIBASE_MAPPING.properties.filter((p) =>
    p.positions.includes(position),
  );
}

/** The canonical node column mapping for `column`. */
export function nodeColumnMapping(
  column: string,
): WikibaseColumnMapping | undefined {
  return WIKIBASE_MAPPING.nodeColumns.find((c) => c.column === column);
}

/** The canonical edge column mapping for `column`. */
export function edgeColumnMapping(
  column: string,
): WikibaseColumnMapping | undefined {
  return WIKIBASE_MAPPING.edgeColumns.find((c) => c.column === column);
}

/** The redistribution partition a stored licence tier belongs to. */
export function licencePartitionFor(tier: string): string | undefined {
  const partitions = WIKIBASE_MAPPING.licenceModel.partitions;
  return Object.keys(partitions).find((name) =>
    partitions[name].tiers.includes(tier),
  );
}

/**
 * A statement's effective redistribution tier: the LEAST restrictive tier among its
 * reference blocks, per `licenceModel.statementTierRule`. One permissive reference is
 * enough to redistribute a claim — the restricted reference block is dropped, not the
 * statement. Returns `undefined` for a statement with no reference block, which the
 * provenance model refuses at import rather than admitting as unsourced-but-equal.
 */
export function effectiveLicenceTier(
  referenceTiers: readonly string[],
): string | undefined {
  const order = WIKIBASE_MAPPING.licenceModel.restrictivenessOrder;
  let best: string | undefined;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const tier of referenceTiers) {
    const rank = order.indexOf(tier);
    if (rank < 0) {
      throw new Error(`wikibase-mapping: unknown licence tier ${tier}`);
    }
    if (rank < bestRank) {
      bestRank = rank;
      best = tier;
    }
  }
  return best;
}

/** One hard-slice case by key (121 US-3). */
export function hardSliceCase(key: string): WikibaseHardSliceCase | undefined {
  return WIKIBASE_MAPPING.hardSlice.cases.find((c) => c.key === key);
}

/** One hard-slice entity by csid. */
export function hardSliceEntity(csid: string): WikibaseHardSliceEntity | undefined {
  return WIKIBASE_MAPPING.hardSlice.entities.find((e) => e.csid === csid);
}

/** Every committed `.rq` fixture the mapping references, deduplicated. */
export function referencedQueries(
  mapping: WikibaseMapping = WIKIBASE_MAPPING,
): string[] {
  const paths = new Set<string>([mapping.identity.resolution.query]);
  for (const partition of Object.values(mapping.licenceModel.partitions)) {
    if (partition.query !== null) paths.add(partition.query);
  }
  for (const entry of mapping.hardSlice.cases) {
    for (const query of entry.queries) paths.add(query.query);
  }
  return [...paths].sort();
}

/** The declared obligations for one downstream consumer. */
export function downstreamConsumer(
  consumer: string,
): WikibaseDownstreamConsumer | undefined {
  return WIKIBASE_MAPPING.downstreamContract.consumers.find(
    (c) => c.consumer === consumer,
  );
}

/** The inputs the rank rule reads for one statement. */
export interface WikibaseRankInput {
  /**
   * The derived trust tier, in the readiness form the mapping's `trustTierInput`
   * specifies (`classifyTrustTier` with `source` omitted, except for `inferred:` rows).
   */
  readonly trustTier: TrustTier;
  /**
   * The source's own consensus level for the claim, in `[0,1]`, when the source
   * records one (`urheimat-hypotheses.tsv`'s `scholarly_consensus_level`). Omitted
   * when it does not — which is the common case.
   */
  readonly consensus?: number | null;
  /** The statement's rubric confidence; `0` marks a `stub-needs-curation` placeholder. */
  readonly confidence?: number | null;
  /** A curation decision has recorded this claim as superseded. */
  readonly superseded?: boolean;
}

/** Consensus at or above this is the group's preferred claim. */
export const CONSENSUS_PREFERRED_FLOOR = 0.8;
/** Consensus below this is a rejected claim — deprecated, but still addressable. */
export const CONSENSUS_DEPRECATED_CEILING = 0.3;

/**
 * The rank rule, as {@link WIKIBASE_MAPPING}'s `ranks` block states it, in order:
 *
 *  1. an explicit supersession signal — a curation decision, or the zero confidence
 *     of a `stub-needs-curation` placeholder — is `deprecated`;
 *  2. a source-recorded consensus level bands the claim, and OUTRANKS the tier: the
 *     trust tier says how much the provenance is trusted, the consensus says what the
 *     field concluded, and for competing scholarly claims the second is the question;
 *  3. otherwise the base rank from the derived trust tier — `curated` is preferred,
 *     everything else is normal. `quarantine` and `inferred` are deliberately NOT
 *     deprecated: `deprecated` asserts a claim is wrong, which unvetted and derived
 *     are not.
 *
 * Pinned by `contracts/wikibase-mapping.test.ts` against the document, so the code and
 * the written-down rule cannot drift apart.
 */
export function wikibaseRankFor(
  input: WikibaseRankInput,
  mapping: WikibaseMapping = WIKIBASE_MAPPING,
): WikibaseRank {
  if (input.superseded === true) return "deprecated";
  if (input.confidence === 0) return "deprecated";
  if (typeof input.consensus === "number") {
    if (input.consensus >= CONSENSUS_PREFERRED_FLOOR) return "preferred";
    if (input.consensus >= CONSENSUS_DEPRECATED_CEILING) return "normal";
    return "deprecated";
  }
  return mapping.ranks.baseRankByTrustTier[input.trustTier];
}

/**
 * Assert the mapping places EVERY canonical schema element and is internally
 * consistent. Throws {@link Error} on the first violation. Checks, in order:
 *
 * - totality — every canonical node column, edge column, learned-inference column,
 *   node type and edge type has exactly one entry (this is the drift gate: a schema
 *   element with no destination fails here, so the mapping cannot fall behind);
 * - no orphan entries referencing a column or type the schema does not declare;
 * - the property registry is unique, and every position it declares is real;
 * - every destination names a declared property, in a position that property supports;
 * - every provenance column lands in a reference block;
 * - every item-class group is total over its declared key source (canonical node types,
 *   the confidence rubric, the egress policy's stored licence tiers) and is the value
 *   set of a `wikibase-item` property;
 * - the rank model covers every trust tier with a real rank;
 * - the identity resolution places all three csid minting paths and points at a
 *   committed `.rq` fixture;
 * - the licence partitions are disjoint and TOTAL over the stored licence tiers, so
 *   "exactly the permissive core" is a claim about a complete cover;
 * - every downstream consumer states both what must change and what must not.
 */
export function assertValidWikibaseMapping(
  mapping: WikibaseMapping = WIKIBASE_MAPPING,
): void {
  // Lookups resolve against the mapping under test, never the module-level
  // document — otherwise the validator would pass a broken draft by consulting
  // the committed one, which is the one bug a drift gate must not have.
  const propertyByKey = new Map(mapping.properties.map((p) => [p.key, p]));
  const groupByName = new Map(mapping.itemClasses.map((g) => [g.group, g]));
  const property = (key: string): WikibaseProperty | undefined =>
    propertyByKey.get(key);
  const group = (name: string): WikibaseItemClassGroup | undefined =>
    groupByName.get(name);

  const propertyKeys = new Set<string>();
  const labels = new Set<string>();
  for (const entry of mapping.properties) {
    if (propertyKeys.has(entry.key)) {
      throw new Error(`wikibase-mapping: duplicate property key ${entry.key}`);
    }
    propertyKeys.add(entry.key);
    if (entry.positions.length === 0) {
      throw new Error(
        `wikibase-mapping: property ${entry.key} declares no position`,
      );
    }
    for (const position of entry.positions) {
      if (!POSITIONS.has(position)) {
        throw new Error(
          `wikibase-mapping: property ${entry.key} declares unknown position ${position}`,
        );
      }
    }
    if (labels.has(entry.label)) {
      // Wikibase enforces property-label uniqueness, so a duplicate here is a
      // bootstrap that would silently reuse the wrong property.
      throw new Error(
        `wikibase-mapping: duplicate property label ${entry.label}`,
      );
    }
    labels.add(entry.label);
  }

  const groups = new Set<string>();
  for (const entry of mapping.itemClasses) {
    if (groups.has(entry.group)) {
      throw new Error(`wikibase-mapping: duplicate item-class group ${entry.group}`);
    }
    groups.add(entry.group);
    const valueOf = property(entry.valueOf);
    if (valueOf === undefined) {
      throw new Error(
        `wikibase-mapping: item-class group ${entry.group} is the value of unknown property ${entry.valueOf}`,
      );
    }
    if (valueOf.datatype !== "wikibase-item") {
      throw new Error(
        `wikibase-mapping: item-class group ${entry.group} is the value of ${entry.valueOf}, whose datatype is ${valueOf.datatype}, not wikibase-item`,
      );
    }
    const keys = new Set<string>();
    for (const member of entry.members) {
      if (keys.has(member.key)) {
        throw new Error(
          `wikibase-mapping: item-class group ${entry.group} declares ${member.key} twice`,
        );
      }
      keys.add(member.key);
    }
  }

  /** Check one column table is total over the canonical columns it maps. */
  const checkColumns = (
    table: string,
    declared: readonly { readonly field: string }[],
    entries: readonly WikibaseColumnMapping[],
  ): void => {
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.column)) {
        throw new Error(
          `wikibase-mapping: ${table} column ${entry.column} is mapped more than once`,
        );
      }
      seen.add(entry.column);
      if (!declared.some((c) => c.field === entry.column)) {
        throw new Error(
          `wikibase-mapping: ${table} entry ${entry.column} is not a canonical ${table} column`,
        );
      }
      assertEntry(`${table} column ${entry.column}`, entry);
    }
    for (const column of declared) {
      if (!seen.has(column.field)) {
        throw new Error(
          `wikibase-mapping: canonical ${table} column ${column.field} has no destination — the mapping has fallen behind canonical-schema.json`,
        );
      }
    }
  };

  /** Shared per-entry checks: known destination, right selector, real property. */
  function assertEntry(where: string, entry: WikibaseColumnMapping): void {
    if (!DESTINATIONS.has(entry.destination)) {
      throw new Error(
        `wikibase-mapping: ${where} has unknown destination ${entry.destination}`,
      );
    }
    if (entry.destination === "not-modelled" && !entry.reason) {
      throw new Error(`wikibase-mapping: ${where} is not-modelled without a reason`);
    }
    if (entry.destination === "term") {
      if (entry.term === undefined || !TERM_SLOTS.has(entry.term)) {
        throw new Error(
          `wikibase-mapping: ${where} is a term destination without a valid term slot`,
        );
      }
      return;
    }
    if (entry.destination === "structural" || entry.destination === "not-modelled") {
      if (entry.property !== undefined) {
        throw new Error(
          `wikibase-mapping: ${where} is ${entry.destination} but names property ${entry.property}`,
        );
      }
      return;
    }
    if (entry.propertySource !== undefined) {
      if (entry.propertySource !== "edge-type") {
        throw new Error(
          `wikibase-mapping: ${where} has unknown propertySource ${entry.propertySource}`,
        );
      }
      return;
    }
    if (entry.property === undefined) {
      throw new Error(
        `wikibase-mapping: ${where} has destination ${entry.destination} but names no property`,
      );
    }
    const declared = property(entry.property);
    if (declared === undefined) {
      throw new Error(
        `wikibase-mapping: ${where} names undeclared property ${entry.property}`,
      );
    }
    const position = positionFor(entry.destination);
    if (position !== null && !declared.positions.includes(position)) {
      throw new Error(
        `wikibase-mapping: ${where} writes ${entry.property} in ${position} position, which it does not declare`,
      );
    }
    if (entry.itemClassGroup !== undefined && group(entry.itemClassGroup) === undefined) {
      throw new Error(
        `wikibase-mapping: ${where} references unknown item-class group ${entry.itemClassGroup}`,
      );
    }
  }

  checkColumns("node", CANONICAL_SCHEMA.node.columns, mapping.nodeColumns);
  checkColumns("edge", CANONICAL_SCHEMA.edge.columns, mapping.edgeColumns);
  checkColumns(
    "learned-inference",
    CANONICAL_SCHEMA.learnedInference.columns,
    mapping.learnedInferenceColumns,
  );

  // Provenance is a reference block, not four loose columns.
  for (const [table, columns, entries] of [
    ["node", CANONICAL_SCHEMA.provenanceColumns.node, mapping.nodeColumns],
    ["edge", CANONICAL_SCHEMA.provenanceColumns.edge, mapping.edgeColumns],
  ] as const) {
    for (const column of columns) {
      const entry = entries.find((c) => c.column === column);
      if (entry === undefined || entry.destination !== "reference") {
        throw new Error(
          `wikibase-mapping: ${table} provenance column ${column} must have destination reference`,
        );
      }
    }
  }

  // Node types → class items; edge types → relation properties.
  const nodeTypeNames = new Set(mapping.nodeTypes.map((n) => n.name));
  for (const declared of CANONICAL_SCHEMA.nodeTypes) {
    if (!nodeTypeNames.has(declared.name)) {
      throw new Error(
        `wikibase-mapping: canonical node type ${declared.name} has no destination — the mapping has fallen behind canonical-schema.json`,
      );
    }
  }
  for (const entry of mapping.nodeTypes) {
    if (nodeTypeByName(entry.name) === undefined) {
      throw new Error(
        `wikibase-mapping: nodeTypes entry ${entry.name} is not a canonical node type`,
      );
    }
    const classGroup = group(entry.itemClassGroup);
    if (classGroup === undefined) {
      throw new Error(
        `wikibase-mapping: node type ${entry.name} references unknown item-class group ${entry.itemClassGroup}`,
      );
    }
    if (!classGroup.members.some((m) => m.key === entry.itemClassKey)) {
      throw new Error(
        `wikibase-mapping: node type ${entry.name} has no class item ${entry.itemClassKey} in group ${classGroup.group}`,
      );
    }
  }

  const edgeTypeNames = new Set(mapping.edgeTypes.map((e) => e.name));
  for (const declared of CANONICAL_SCHEMA.edgeTypes) {
    if (!edgeTypeNames.has(declared.name)) {
      throw new Error(
        `wikibase-mapping: canonical edge type ${declared.name} has no destination — the mapping has fallen behind canonical-schema.json`,
      );
    }
  }
  for (const entry of mapping.edgeTypes) {
    const declared = edgeTypeByName(entry.name);
    if (declared === undefined) {
      throw new Error(
        `wikibase-mapping: edgeTypes entry ${entry.name} is not a canonical edge type`,
      );
    }
    if (declared.type !== entry.edgeToken) {
      throw new Error(
        `wikibase-mapping: edge type ${entry.name} declares token ${entry.edgeToken}, canonical-schema.json says ${declared.type}`,
      );
    }
    const relation = property(entry.property);
    if (relation === undefined) {
      throw new Error(
        `wikibase-mapping: edge type ${entry.name} names undeclared property ${entry.property}`,
      );
    }
    if (relation.datatype !== "wikibase-item") {
      throw new Error(
        `wikibase-mapping: edge type ${entry.name} uses ${entry.property}, whose datatype is ${relation.datatype}, not wikibase-item`,
      );
    }
    if (relation.edgeToken !== entry.edgeToken) {
      throw new Error(
        `wikibase-mapping: property ${entry.property} carries token ${relation.edgeToken}, not ${entry.edgeToken}`,
      );
    }
  }

  // The rubric and the licence tiers are vocabularies this mapping may not fork.
  const confidenceGroup = group(
    mapping.provenance.confidenceRubricHome.itemClassGroup,
  );
  if (confidenceGroup === undefined) {
    throw new Error(
      "wikibase-mapping: the confidence rubric has no item-class group to live in",
    );
  }
  for (const className of CONFIDENCE_RUBRIC.order) {
    if (!confidenceGroup.members.some((m) => m.key === className)) {
      throw new Error(
        `wikibase-mapping: confidence class ${className} has no class item — the mapping has fallen behind confidence-rubric.json`,
      );
    }
  }
  const licenceGroup = group("licence-tier");
  if (licenceGroup === undefined) {
    throw new Error("wikibase-mapping: no licence-tier item-class group");
  }
  for (const tier of EGRESS_POLICY.licensePolicy.storedTiers) {
    if (!licenceGroup.members.some((m) => m.key === tier)) {
      throw new Error(
        `wikibase-mapping: stored licence tier ${tier} has no class item — the mapping has fallen behind egress-policy.json`,
      );
    }
  }

  // Every reference property named by the provenance model must exist and be usable there.
  for (const key of mapping.provenance.referenceProperties) {
    const declared = property(key);
    if (declared === undefined) {
      throw new Error(
        `wikibase-mapping: provenance references undeclared property ${key}`,
      );
    }
    if (!declared.positions.includes("reference")) {
      throw new Error(
        `wikibase-mapping: provenance property ${key} does not declare reference position`,
      );
    }
  }

  // The rank model must cover every trust tier with a real rank.
  const ranks = new Set<string>(mapping.ranks.values);
  for (const rank of mapping.ranks.values) {
    if (!ALL_WIKIBASE_RANKS.includes(rank)) {
      throw new Error(`wikibase-mapping: unknown rank ${rank}`);
    }
  }
  for (const tier of Object.keys(mapping.ranks.baseRankByTrustTier)) {
    const rank = mapping.ranks.baseRankByTrustTier[tier as TrustTier];
    if (!ranks.has(rank)) {
      throw new Error(
        `wikibase-mapping: trust tier ${tier} maps to unknown rank ${rank}`,
      );
    }
  }

  // The anchor statement must be a real, item-valued statement property.
  const anchor = property(mapping.anchorStatement.property);
  if (anchor === undefined || !anchor.positions.includes("statement")) {
    throw new Error(
      `wikibase-mapping: anchor statement property ${mapping.anchorStatement.property} is not a declared statement property`,
    );
  }

  // Identity: both keys must be declared statement properties.
  for (const key of [
    mapping.identity.csidProperty,
    mapping.identity.qidAnchorProperty,
  ]) {
    const declared = property(key);
    if (declared === undefined || !declared.positions.includes("statement")) {
      throw new Error(
        `wikibase-mapping: identity property ${key} is not a declared statement property`,
      );
    }
  }

  // Identity resolution (121 US-2): the resolver query and the minting paths.
  const resolution = mapping.identity.resolution;
  if (!resolution.query.endsWith(".rq")) {
    throw new Error(
      `wikibase-mapping: identity resolution query ${resolution.query} is not a committed .rq fixture`,
    );
  }
  const mintingPaths = new Set(resolution.mintingPaths.map((p) => p.path));
  for (const path of ["qid-anchored", "alias-anchored", "name-anchored"] as const) {
    if (!mintingPaths.has(path)) {
      throw new Error(
        `wikibase-mapping: identity resolution does not place the ${path} csid minting path`,
      );
    }
  }

  // The licence model (121 US-2): a first-class, selectable tier on every statement.
  const licence = mapping.licenceModel;
  for (const key of [licence.spdxProperty, licence.tierProperty]) {
    const declared = property(key);
    if (declared === undefined) {
      throw new Error(`wikibase-mapping: licence model names undeclared property ${key}`);
    }
    if (!declared.positions.includes(licence.position)) {
      throw new Error(
        `wikibase-mapping: licence property ${key} does not declare ${licence.position} position`,
      );
    }
  }
  const tierGroup = group(licence.itemClassGroup);
  if (tierGroup === undefined) {
    throw new Error(
      `wikibase-mapping: licence model references unknown item-class group ${licence.itemClassGroup}`,
    );
  }
  const tierKeys = new Set(tierGroup.members.map((m) => m.key));
  // The restrictiveness order has to be total: a tier missing from it has no
  // position in the least-restrictive rule, so its statements land nowhere.
  if (
    licence.restrictivenessOrder.length !== tierKeys.size ||
    !licence.restrictivenessOrder.every((tier) => tierKeys.has(tier))
  ) {
    throw new Error(
      `wikibase-mapping: restrictivenessOrder is not total over the ${licence.itemClassGroup} group`,
    );
  }
  // The partitions must be disjoint and total over the same tiers, or "exactly the
  // permissive-core statements" is a claim about an incomplete cover.
  const placed = new Set<string>();
  for (const [name, partition] of Object.entries(licence.partitions)) {
    for (const tier of partition.tiers) {
      if (!tierKeys.has(tier)) {
        throw new Error(
          `wikibase-mapping: licence partition ${name} names unknown tier ${tier}`,
        );
      }
      if (placed.has(tier)) {
        throw new Error(
          `wikibase-mapping: licence tier ${tier} is in more than one partition`,
        );
      }
      placed.add(tier);
    }
    if (partition.query !== null && !partition.query.endsWith(".rq")) {
      throw new Error(
        `wikibase-mapping: licence partition ${name} query ${partition.query} is not a committed .rq fixture`,
      );
    }
  }
  for (const tier of tierKeys) {
    if (!placed.has(tier)) {
      throw new Error(
        `wikibase-mapping: licence tier ${tier} is in no partition — it could be neither published nor withheld deliberately`,
      );
    }
  }

  // The downstream contract (121 US-2): every consumer says both halves.
  const downstream = mapping.downstreamContract;
  if (downstream.consumers.length === 0) {
    throw new Error("wikibase-mapping: the downstream contract names no consumer");
  }
  for (const consumer of downstream.consumers) {
    if (consumer.mustNotChange.length === 0 || consumer.mustChange.length === 0) {
      throw new Error(
        `wikibase-mapping: downstream consumer ${consumer.consumer} does not state both what must change and what must not`,
      );
    }
  }

  // The bootstrap (121 US-3): the ontology is derived from this document, so the
  // property it writes the rubric priors with has to be one this document declares.
  const bootstrap = mapping.bootstrap;
  const priorProperty = property(bootstrap.confidencePriors.property);
  if (priorProperty === undefined || !priorProperty.positions.includes("statement")) {
    throw new Error(
      `wikibase-mapping: bootstrap writes confidence priors with ${bootstrap.confidencePriors.property}, which is not a declared statement property`,
    );
  }
  if (priorProperty.key === mapping.provenance.confidenceRubricHome.valueProperty) {
    // Sharing one property would make `confidence` mean both "how confident is this
    // claim" and "what is this class's prior", and a reader could not tell which.
    throw new Error(
      "wikibase-mapping: the rubric prior must not reuse the statement confidence property",
    );
  }
  if (!(bootstrap.descriptionLimit > 0)) {
    throw new Error("wikibase-mapping: bootstrap declares no description limit");
  }
  for (const [field, value] of Object.entries({
    script: bootstrap.script,
    artifact: bootstrap.artifact,
    runner: bootstrap.runner,
    pinnedBy: bootstrap.equivalence.pinnedBy,
  })) {
    if (!value) {
      throw new Error(`wikibase-mapping: bootstrap declares no ${field}`);
    }
  }

  // The hard slice (121 US-3). Everything it names must resolve against the ontology
  // this document declares: a case that referenced a renamed property would otherwise
  // sit here reading as proof while the query it runs returned nothing.
  const slice = mapping.hardSlice;
  const memberOf = (group_: string, key: string): boolean =>
    group(group_)?.members.some((m) => m.key === key) === true;

  const entityCsids = new Set<string>();
  for (const entity of slice.entities) {
    entityCsids.add(entity.csid);
    if (!memberOf("node-type", entity.nodeType)) {
      throw new Error(
        `wikibase-mapping: hard-slice entity ${entity.csid} is a ${entity.nodeType}, which has no class item`,
      );
    }
    if (entity.origin === "synthetic" && !entity.label) {
      throw new Error(
        `wikibase-mapping: synthetic hard-slice entity ${entity.csid} has no label to create it under`,
      );
    }
  }

  const statementIds = new Set<string>();
  for (const edge of slice.corpusEdges) {
    statementIds.add(edge.id);
    for (const endpoint of [edge.start, edge.end]) {
      if (!entityCsids.has(endpoint)) {
        throw new Error(
          `wikibase-mapping: hard-slice edge ${edge.id} needs entity ${endpoint}, which the slice does not load`,
        );
      }
    }
    const declared = mapping.edgeTypes.find((e) => e.edgeToken === edge.edgeToken);
    if (declared === undefined || declared.property !== edge.property) {
      throw new Error(
        `wikibase-mapping: hard-slice edge ${edge.id} writes ${edge.edgeToken} with ${edge.property}, which is not the relation property the mapping assigns it`,
      );
    }
    // The declared rank must be the rank the rule produces from the declared inputs,
    // or the slice would demonstrate a rank model this document does not describe.
    const expected = wikibaseRankFor(edge.rankInputs, mapping);
    if (expected !== edge.rank) {
      throw new Error(
        `wikibase-mapping: hard-slice edge ${edge.id} declares rank ${edge.rank}, but the rank rule yields ${expected}`,
      );
    }
  }

  for (const statement of slice.syntheticStatements) {
    statementIds.add(statement.id);
    if (statement.attachesTo !== undefined) {
      if (!statementIds.has(statement.attachesTo)) {
        throw new Error(
          `wikibase-mapping: synthetic reference ${statement.id} attaches to unknown statement ${statement.attachesTo}`,
        );
      }
    } else {
      const relation = statement.property ? property(statement.property) : undefined;
      if (relation === undefined || !relation.positions.includes("statement")) {
        throw new Error(
          `wikibase-mapping: synthetic statement ${statement.id} names no declared statement property`,
        );
      }
      if (statement.value === undefined || !entityCsids.has(statement.value)) {
        throw new Error(
          `wikibase-mapping: synthetic statement ${statement.id} points at ${statement.value}, which the slice does not load`,
        );
      }
      if (statement.subject === undefined || !entityCsids.has(statement.subject)) {
        throw new Error(
          `wikibase-mapping: synthetic statement ${statement.id} is about ${statement.subject}, which the slice does not load`,
        );
      }
      const expected = wikibaseRankFor(statement.rankInputs!, mapping);
      if (expected !== statement.rank) {
        throw new Error(
          `wikibase-mapping: synthetic statement ${statement.id} declares rank ${statement.rank}, but the rank rule yields ${expected}`,
        );
      }
    }
    if (!memberOf(licence.itemClassGroup, statement.reference.licenceTier)) {
      throw new Error(
        `wikibase-mapping: synthetic statement ${statement.id} cites licence tier ${statement.reference.licenceTier}, which has no class item`,
      );
    }
    if (
      !memberOf(
        mapping.provenance.confidenceRubricHome.itemClassGroup,
        statement.reference.confidenceClass,
      )
    ) {
      throw new Error(
        `wikibase-mapping: synthetic statement ${statement.id} cites confidence class ${statement.reference.confidenceClass}, which has no class item`,
      );
    }
  }

  if (slice.cases.length === 0) {
    throw new Error("wikibase-mapping: the hard slice states no case");
  }
  for (const entry of slice.cases) {
    if (entry.queries.length === 0) {
      throw new Error(`wikibase-mapping: hard-slice case ${entry.key} runs no query`);
    }
    for (const query of entry.queries) {
      if (!query.query.startsWith("contracts/wikibase-queries/") || !query.query.endsWith(".rq")) {
        throw new Error(
          `wikibase-mapping: hard-slice case ${entry.key} names ${query.query}, which is not a committed fixture`,
        );
      }
      const expectations = [
        ...(query.expect.contains ?? []),
        ...(query.expect.excludes ?? []),
      ];
      for (const expectation of expectations) {
        if ((expectation.value === undefined) === (expectation.item === undefined)) {
          throw new Error(
            `wikibase-mapping: hard-slice case ${entry.key} expects ?${expectation.var} with neither a value nor an item (or with both)`,
          );
        }
        if (expectation.item !== undefined) {
          const [groupName, key] = expectation.item.split(":");
          if (!memberOf(groupName, key)) {
            throw new Error(
              `wikibase-mapping: hard-slice case ${entry.key} expects unknown class item ${expectation.item}`,
            );
          }
        }
      }
    }
  }

  for (const limitation of mapping.knownLimitations) {
    if (!limitation.workaround) {
      throw new Error(
        `wikibase-mapping: known limitation ${limitation.id} has no workaround`,
      );
    }
  }
}
