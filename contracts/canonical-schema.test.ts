import { describe, it, expect } from "vitest";
import {
  CANONICAL_SCHEMA,
  assertValidCanonicalSchema,
  nodeHeaderRow,
  edgeHeaderRow,
  nodeProvenanceColumns,
  edgeProvenanceColumns,
  edgeInferenceColumns,
  edgeInferenceHeaderRow,
  isValidLearnedProbability,
  nodeTypeByName,
  edgeTypeByName,
  nodeLabels,
  edgeTypeTokens,
} from "./canonical-schema.ts";

// The node/edge type vocabulary the convergence PRD (US-001) ratifies. Kept
// here as an independent copy so a silent edit to canonical-schema.json trips.
const EXPECTED_NODE_TYPES = [
  "language",
  "language-family",
  "writing-system",
  "culture",
  "archaeological-culture",
  "urheimat-hypothesis",
  "religion",
  "deity",
  "myth-motif",
  "art-tradition",
  "literary-tradition",
  "cuisine",
  "ingredient",
  "trade-good",
  "battle",
  "place",
  "migration-route",
  "asset",
  "character",
  "building",
  "business",
];

const EXPECTED_EDGE_TYPES = [
  "descended-from",
  "split-from",
  "merged-with",
  "influenced-by",
  "conquered-by",
  "absorbed-into",
  "spoken-in",
  "located-in",
  "contemporary-with",
  "part-of-period",
  "borrowed-from",
  "cognate-with",
  "derived-from",
  "syncretized-with",
  "depicts",
  "mentions",
  "parent-of",
  "spouse-of",
  "employed-by",
  "resides-in",
  "caused-by",
];

describe("canonical schema contract (US-001)", () => {
  it("is well-formed", () => {
    expect(() => assertValidCanonicalSchema()).not.toThrow();
  });

  it("declares exactly the ratified node types", () => {
    expect(CANONICAL_SCHEMA.nodeTypes.map((t) => t.name)).toEqual(
      EXPECTED_NODE_TYPES,
    );
  });

  it("declares exactly the ratified edge types", () => {
    expect(CANONICAL_SCHEMA.edgeTypes.map((t) => t.name)).toEqual(
      EXPECTED_EDGE_TYPES,
    );
  });

  it("gives every node type a unique PascalCase :LABEL", () => {
    const labels = nodeLabels();
    expect(new Set(labels).size).toBe(labels.length);
    for (const label of labels) {
      expect(label).toMatch(/^[A-Z][A-Za-z]+$/);
    }
  });

  it("gives every edge type a unique SCREAMING_SNAKE :TYPE token", () => {
    const tokens = edgeTypeTokens();
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
    }
  });

  it("uses a tab delimiter and Neo4j-import structural headers", () => {
    expect(CANONICAL_SCHEMA.delimiter).toBe("\t");
    expect(nodeHeaderRow().split("\t")[0]).toBe("csid:ID");
    expect(nodeHeaderRow()).toContain(":LABEL");
    const edgeCells = edgeHeaderRow().split("\t");
    expect(edgeCells.slice(0, 3)).toEqual([":START_ID", ":END_ID", ":TYPE"]);
  });

  it("carries typed Neo4j suffixes on numeric columns", () => {
    const nodeHeaders = CANONICAL_SCHEMA.node.columns.map((c) => c.header);
    expect(nodeHeaders).toContain("time_start:int");
    expect(nodeHeaders).toContain("lat:float");
    expect(nodeHeaders).toContain("confidence:float");
    expect(CANONICAL_SCHEMA.edge.columns.map((c) => c.header)).toContain(
      "confidence:float",
    );
  });

  it("mandates the required provenance columns on nodes and edges (incl. v1.1 license)", () => {
    // v1.1.0 adds a per-record SPDX `license` to the mandatory provenance set.
    const required = [
      "source",
      "source_url",
      "retrieved_at",
      "confidence",
      "license",
    ];
    expect(nodeProvenanceColumns()).toEqual(required);
    expect(edgeProvenanceColumns()).toEqual(required);
    for (const family of [
      CANONICAL_SCHEMA.node.columns,
      CANONICAL_SCHEMA.edge.columns,
    ]) {
      for (const name of required) {
        expect(family.find((c) => c.field === name)?.required).toBe(true);
      }
    }
  });

  it("is schema v1.4.0 with the asset node type + depicts/mentions edges", () => {
    expect(CANONICAL_SCHEMA.version).toBe("1.4.0");
    // v1.2 adds the sha256-identified `asset` node + its personal-tier edges.
    expect(nodeTypeByName("asset")?.label).toBe("Asset");
    expect(edgeTypeByName("depicts")?.type).toBe("DEPICTS");
    expect(edgeTypeByName("mentions")?.type).toBe("MENTIONS");
    // depicts/mentions originate from an asset (from-constrained, unconstrained target).
    expect(edgeTypeByName("depicts")?.from).toEqual(["asset"]);
    expect(edgeTypeByName("depicts")?.to).toEqual([]);
    // Edges now carry a source_query citation column (role provenance, optional).
    const edgeSourceQuery = CANONICAL_SCHEMA.edge.columns.find(
      (c) => c.field === "source_query",
    );
    expect(edgeSourceQuery?.role).toBe("provenance");
    expect(edgeSourceQuery?.required).toBe(false);
    // v1.3 adds the Insimul Bridge-2 vocabulary (insimul-bridge US-003).
    expect(nodeTypeByName("character")?.label).toBe("Character");
    expect(nodeTypeByName("building")?.label).toBe("Building");
    expect(nodeTypeByName("business")?.label).toBe("Business");
    expect(edgeTypeByName("parent-of")?.type).toBe("PARENT_OF");
    expect(edgeTypeByName("spouse-of")?.type).toBe("SPOUSE_OF");
    expect(edgeTypeByName("employed-by")?.type).toBe("EMPLOYED_BY");
    expect(edgeTypeByName("resides-in")?.type).toBe("RESIDES_IN");
    expect(edgeTypeByName("caused-by")?.type).toBe("CAUSED_BY");
    // Genealogy/occupancy edges are endpoint-constrained; causality is generic
    // (a truth event has no canonical node type of its own yet).
    expect(edgeTypeByName("parent-of")?.from).toEqual(["character"]);
    expect(edgeTypeByName("parent-of")?.to).toEqual(["character"]);
    expect(edgeTypeByName("employed-by")?.to).toEqual(["business"]);
    expect(edgeTypeByName("resides-in")?.to).toEqual(["building"]);
    expect(edgeTypeByName("caused-by")?.from).toEqual([]);
    expect(edgeTypeByName("caused-by")?.to).toEqual([]);
    // Both families carry an SPDX `license` provenance column.
    for (const family of [
      CANONICAL_SCHEMA.node.columns,
      CANONICAL_SCHEMA.edge.columns,
    ]) {
      const license = family.find((c) => c.field === "license");
      expect(license?.role).toBe("provenance");
      expect(license?.type).toBe("string");
      expect(license?.required).toBe(true);
    }
  });

  describe("learned inference (schema v1.4, the cross-repo 'v1.2' label)", () => {
    it("declares the two columns as an appended edge EXTENSION, not canonical cells", () => {
      const inference = CANONICAL_SCHEMA.learnedInference;
      expect(inference.family).toBe("edge");
      expect(inference.placement).toBe("extension");
      expect(edgeInferenceColumns()).toEqual([
        "learned_probability",
        "reasoning_scope",
      ]);
      // The canonical edge tuple is untouched — it is the prefix the embedded
      // agora translation engine renders, and a cell inside it breaks byte-parity.
      for (const field of edgeInferenceColumns()) {
        expect(
          CANONICAL_SCHEMA.edge.columns.some((c) => c.field === field),
        ).toBe(false);
        expect(
          CANONICAL_SCHEMA.node.columns.some((c) => c.field === field),
        ).toBe(false);
      }
      expect(edgeInferenceHeaderRow().startsWith(`${edgeHeaderRow()}\t`)).toBe(
        true,
      );
      expect(edgeInferenceHeaderRow().split("\t").slice(-2)).toEqual([
        "learned_probability:float",
        "reasoning_scope",
      ]);
    });

    it("types the columns: an optional :float probability + a string scope", () => {
      const byField = new Map(
        CANONICAL_SCHEMA.learnedInference.columns.map((c) => [c.field, c]),
      );
      const probability = byField.get("learned_probability");
      expect(probability?.header).toBe("learned_probability:float");
      expect(probability?.type).toBe("float");
      expect(probability?.role).toBe("inference");
      expect(probability?.required).toBe(false);
      const scope = byField.get("reasoning_scope");
      expect(scope?.header).toBe("reasoning_scope");
      expect(scope?.type).toBe("string");
      expect(scope?.role).toBe("inference");
      expect(scope?.required).toBe(false);
    });

    it("keeps them out of provenance — a learned value is not a trust claim", () => {
      // Conflating the model probability with the curated `confidence` prior is
      // the whole failure mode this extension exists to prevent.
      for (const field of edgeInferenceColumns()) {
        expect(edgeProvenanceColumns()).not.toContain(field);
        expect(nodeProvenanceColumns()).not.toContain(field);
      }
      expect(CANONICAL_SCHEMA.learnedInference.distinctFrom).toBe("confidence");
      expect(
        CANONICAL_SCHEMA.edge.columns.find((c) => c.field === "confidence")
          ?.role,
      ).toBe("provenance");
      // Graph-owned: the write-back path must never push these into a lexicon.
      expect(CANONICAL_SCHEMA.learnedInference.writeBack).toBe(false);
    });

    it("bounds the probability to the contract's inclusive [0, 1]", () => {
      expect(CANONICAL_SCHEMA.learnedInference.probabilityRange).toEqual({
        min: 0,
        max: 1,
      });
      for (const ok of [0, 0.5, 1]) {
        expect(isValidLearnedProbability(ok)).toBe(true);
      }
      for (const bad of [-0.001, 1.001, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(isValidLearnedProbability(bad)).toBe(false);
      }
    });

    it("rejects an extension column that shadows a canonical edge column", () => {
      const forked: typeof CANONICAL_SCHEMA = {
        ...CANONICAL_SCHEMA,
        learnedInference: {
          ...CANONICAL_SCHEMA.learnedInference,
          columns: [
            {
              field: "confidence",
              header: "confidence:float",
              type: "float",
              role: "inference",
              required: false,
            },
          ],
          probabilityColumn: "confidence",
          scopeColumn: "confidence",
        },
      };
      expect(() => assertValidCanonicalSchema(forked)).toThrow(
        /duplicates a canonical edge column/,
      );
    });

    it("stays well-formed under the runtime validator", () => {
      expect(() => assertValidCanonicalSchema()).not.toThrow();
    });
  });

  it("retains the pinakes id as an alias column on both families", () => {
    expect(CANONICAL_SCHEMA.idScheme.aliasColumn).toBe("pinakes_id");
    expect(
      CANONICAL_SCHEMA.node.columns.find((c) => c.field === "pinakes_id")
        ?.role,
    ).toBe("alias");
    expect(
      CANONICAL_SCHEMA.edge.columns.find((c) => c.field === "pinakes_id")
        ?.role,
    ).toBe("alias");
  });

  it("names the reconciliation anchors", () => {
    expect(CANONICAL_SCHEMA.idScheme.primaryKey).toBe("csid");
    expect(CANONICAL_SCHEMA.idScheme.anchors.all).toContain("wikidata_qid");
    expect(CANONICAL_SCHEMA.idScheme.anchors.language).toContain(
      "language_code",
    );
    expect(CANONICAL_SCHEMA.idScheme.anchors.place).toEqual(
      expect.arrayContaining(["pleiades_id", "tgn_id"]),
    );
  });

  it("resolves node/edge types by name", () => {
    expect(nodeTypeByName("language")?.label).toBe("Language");
    expect(edgeTypeByName("spoken-in")?.type).toBe("SPOKEN_IN");
    expect(nodeTypeByName("nonexistent")).toBeUndefined();
  });

  it("throws when a provenance column is not declared", () => {
    const broken = structuredClone(CANONICAL_SCHEMA);
    (broken.provenanceColumns.node as string[]).push("not_a_column");
    expect(() => assertValidCanonicalSchema(broken)).toThrow(/not_a_column/);
  });
});
