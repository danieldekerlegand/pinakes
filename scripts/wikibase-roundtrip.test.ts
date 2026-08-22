import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  QUERIES_DIR,
  buildEntityIndex,
  csidForEntity,
  entityForCsid,
  entityForQid,
  entityMap,
  licenceTierForSpdx,
  loadNodeIdentityRows,
  loadWikibaseQuery,
  mintingPathFor,
  partitionStatements,
  queryClassPlaceholders,
  renderWikibaseQuery,
  roundTripIdentity,
  sparqlPrefixes,
  statementsForRow,
  type CorpusIdentityRow,
  type WikibaseIdMap,
} from "./wikibase-roundtrip.ts";
import {
  WIKIBASE_MAPPING,
  referencedQueries,
  effectiveLicenceTier,
  itemClassGroup,
  wikibaseProperty,
} from "@contracts/wikibase-mapping";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** The whole node corpus, loaded once — 6.7k rows, read in well under a second. */
const ROWS = loadNodeIdentityRows();
const INDEX = buildEntityIndex(ROWS);
const REPORT = roundTripIdentity(ROWS, INDEX);

/** The declared row count for one `identity.resolution.mintingPaths` entry. */
function declaredRows(path: string): number {
  const entry = WIKIBASE_MAPPING.identity.resolution.mintingPaths.find(
    (p) => p.path === path,
  );
  return entry!.nodeRows;
}

describe("csid -> entity -> csid is the identity function (121 US-2 AC-1)", () => {
  it("round-trips every canonical node row, with nothing lost", () => {
    expect(REPORT.failures).toEqual([]);
    expect(REPORT.rows).toBeGreaterThan(6000);
    expect(REPORT.roundTripped).toBe(REPORT.rows);
    // No two csids collapsed onto one item, and no item invented.
    expect(REPORT.entities).toBe(REPORT.rows);
  });

  it("covers both minting paths the corpus actually uses", () => {
    expect(REPORT.qidAnchored).toBe(declaredRows("qid-anchored"));
    expect(REPORT.aliasMinted).toBe(declaredRows("alias-anchored"));
    expect(REPORT.qidAnchored + REPORT.aliasMinted).toBe(REPORT.rows);
    // The document's declared coverage is the coverage actually measured here.
    expect(WIKIBASE_MAPPING.identity.resolution.harness.coverage).toContain(
      String(REPORT.rows),
    );
  });

  it("resolves a QID-anchored csid to the same entity by either key", () => {
    // Every QID-anchored row agreed, not merely the sampled ones.
    expect(REPORT.bothKeysAgree).toBe(REPORT.qidAnchored);

    const anchored = ROWS.find((r) => r.wikidataQid !== "")!;
    const byCsid = entityForCsid(INDEX, anchored.csid);
    const byQid = entityForQid(INDEX, anchored.wikidataQid, anchored.nodeType);
    expect(byQid.entityId).toBe(byCsid);
    expect(csidForEntity(INDEX, byCsid!)).toBe(anchored.csid);
    expect(anchored.csid).toBe(`cs:${anchored.nodeType}:${anchored.wikidataQid}`);
  });

  it("round-trips the QID-free alias-minted csids, which have no second key", () => {
    const aliasRows = ROWS.filter((r) => r.wikidataQid === "");
    expect(aliasRows.length).toBe(declaredRows("alias-anchored"));
    for (const row of aliasRows) {
      expect(mintingPathFor(row)).toBe("alias-anchored");
      const entityId = entityForCsid(INDEX, row.csid);
      expect(entityId, row.csid).toBeDefined();
      expect(csidForEntity(INDEX, entityId!)).toBe(row.csid);
      // It carries no QID statement, so it is unreachable by the QID key at all.
      expect(INDEX.entities.get(entityId!)!.wikidataQid).toBe("");
    }
  });

  it("reports an ambiguous bare-QID lookup instead of guessing", () => {
    // A QID anchors one entity per node type, not one entity overall.
    expect(REPORT.ambiguousQids.length).toBeGreaterThan(0);
    expect(WIKIBASE_MAPPING.identity.resolution.qidScope.measured).toContain(
      String(REPORT.ambiguousQids.length),
    );
    for (const qid of REPORT.ambiguousQids) {
      const unconstrained = entityForQid(INDEX, qid);
      expect(unconstrained.entityId, qid).toBeUndefined();
      expect(unconstrained.candidates.length).toBeGreaterThan(1);
      // Constrained by node type it is single-valued again, and each candidate
      // still round-trips to its own csid.
      for (const entityId of unconstrained.candidates) {
        const entity = INDEX.entities.get(entityId)!;
        expect(entityForQid(INDEX, qid, entity.nodeType).entityId).toBe(entityId);
        expect(csidForEntity(INDEX, entityId)).toBe(entity.csid);
      }
    }
  });

  it("is stable: a re-import against the recorded map mints nothing", () => {
    const first = entityMap(INDEX);
    const second = buildEntityIndex(ROWS, first);
    expect(second.minted).toEqual([]);
    expect(entityMap(second)).toEqual(first);
    expect(roundTripIdentity(ROWS, second).failures).toEqual([]);
  });

  it("keeps existing entity ids when new rows arrive", () => {
    const existing = entityMap(INDEX);
    const newRow: CorpusIdentityRow = {
      csid: "cs:language:AAA-brand-new",
      nodeType: "language",
      pinakesId: "AAA-brand-new",
      wikidataQid: "",
      license: "CC0-1.0",
      lexicon: "languages.tsv",
    };
    const grown = buildEntityIndex([...ROWS, newRow], existing);
    expect(grown.minted.length).toBe(1);
    // The new row sorts FIRST by csid, and still does not disturb any recorded id.
    for (const [csid, entityId] of Object.entries(existing)) {
      expect(grown.byCsid.get(csid), csid).toBe(entityId);
    }
    expect(csidForEntity(grown, grown.minted[0])).toBe(newRow.csid);
  });

  it("does not let resolution depend on the Q-number", () => {
    // A different deployment mints different ids for the same corpus
    // (`knownLimitations.entity-id-not-csid`); the round trip must not notice.
    const shifted = Object.fromEntries(
      Object.entries(entityMap(INDEX)).map(([csid, id]) => [
        csid,
        `Q${Number(id.slice(1)) + 5000}`,
      ]),
    );
    const other = buildEntityIndex(ROWS, shifted);
    expect(other.minted).toEqual([]);
    expect(roundTripIdentity(ROWS, other).failures).toEqual([]);
    expect(entityForCsid(other, ROWS[0].csid)).not.toBe(
      entityForCsid(INDEX, ROWS[0].csid),
    );
  });
});

describe("the licence tier is selectable per statement (121 US-2 AC-2)", () => {
  it("agrees with the engine's registered SPDX table", () => {
    // The admission decision is the engine's (license_gate.py); this harness only
    // needs to reproduce it offline, so the two are pinned against each other here.
    const source = fs.readFileSync(
      path.join(REPO_ROOT, "engine/src/pinakes_engine/schema/license_class.py"),
      "utf8",
    );
    const table = source.slice(
      source.indexOf("_SPDX_TO_CLASS: dict[str, str] = {"),
      source.indexOf("_SPDX_ALIASES"),
    );
    const pairs = [...table.matchAll(/"([^"]+)":\s*"([^"]+)"/g)];
    // Guard the parse itself: a reformatted table that matched nothing would let
    // every assertion below pass vacuously.
    expect(pairs.length).toBeGreaterThanOrEqual(20);
    expect(pairs.map(([, spdx]) => spdx)).toEqual(
      expect.arrayContaining(["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-NC-4.0"]),
    );
    const tierForClass: Record<string, string> = {
      "public-domain": "core",
      attribution: "core",
      "share-alike": "share-alike",
      "non-commercial": "non-commercial",
    };
    for (const [, spdx, licenseClass] of pairs) {
      expect(licenceTierForSpdx(spdx), spdx).toBe(tierForClass[licenseClass]);
    }
    // The two ends of the range the table does not list.
    expect(licenceTierForSpdx("")).toBe("unstamped");
    expect(licenceTierForSpdx("unknown")).toBe("unknown");
  });

  it("gives a statement the least restrictive tier its references warrant", () => {
    expect(effectiveLicenceTier(["share-alike", "core"])).toBe("core");
    expect(effectiveLicenceTier(["share-alike", "non-commercial"])).toBe("share-alike");
    expect(effectiveLicenceTier(["core"])).toBe("core");
    expect(effectiveLicenceTier([])).toBeUndefined();
  });

  it("partitions the worked example exactly as the design claims", () => {
    const example = WIKIBASE_MAPPING.workedExamples.find(
      (e) => e.id === "licence-tier-selectability",
    ) as unknown as {
      statements: {
        id: string;
        referenceTiers: string[];
        effectiveTier: string;
        partition: string;
      }[];
      expected: Record<string, string[]>;
    };

    const partitions = partitionStatements(
      example.statements.map((s) => ({
        id: s.id,
        subject: "cs:language:Q35668",
        property: "instance-of",
        referenceTiers: s.referenceTiers,
      })),
    );
    for (const claim of example.statements) {
      expect(effectiveLicenceTier(claim.referenceTiers), claim.id).toBe(
        claim.effectiveTier,
      );
    }
    for (const [partition, ids] of Object.entries(example.expected)) {
      expect(partitions[partition].map((s) => s.id).sort()).toEqual([...ids].sort());
    }
    // Disjoint: the statement rescued by a freer source is NOT also excluded.
    expect(partitions["restricted"].map((s) => s.id)).not.toContain(
      "rescued-by-a-freer-source",
    );
    expect(partitions.unreferenced).toEqual([]);
  });

  it("partitions the live corpus, with no statement left unreferenced", () => {
    const partitions = partitionStatements(ROWS.flatMap(statementsForRow));
    const total = Object.values(partitions).reduce((n, s) => n + s.length, 0);
    expect(total).toBe(ROWS.length * 2 + REPORT.qidAnchored);
    expect(partitions.unreferenced).toEqual([]);
    expect(partitions["permissive-core"].length).toBeGreaterThan(0);
    // Every identity statement rides its row's licence, so a permissive-core export
    // can still be resolved by its own primary key.
    const anchored = ROWS.find((r) => r.wikidataQid !== "" && r.license === "CC0-1.0")!;
    expect(statementsForRow(anchored).map((s) => s.property)).toEqual([
      WIKIBASE_MAPPING.anchorStatement.property,
      WIKIBASE_MAPPING.identity.csidProperty,
      WIKIBASE_MAPPING.identity.qidAnchorProperty,
    ]);
    for (const statement of statementsForRow(anchored)) {
      expect(partitions["permissive-core"]).toContainEqual(statement);
    }
    // The corpus has no share-alike / non-commercial row yet, which is what the
    // document says — the query exists ahead of the data on purpose.
    expect(partitions["restricted"]).toEqual([]);
    expect(WIKIBASE_MAPPING.licenceModel.corpusNote).toContain("no share-alike");
  });
});

describe("the committed SPARQL fixtures (121 US-2)", () => {
  const FIXTURES = [
    "entity-by-identity.rq",
    "permissive-core-statements.rq",
    "restricted-statements.rq",
  ];

  const ID_MAP: WikibaseIdMap = {
    concept: "http://localhost:8181",
    properties: Object.fromEntries(
      WIKIBASE_MAPPING.properties.map((p, i) => [p.key, `P${i + 1}`]),
    ),
    items: Object.fromEntries(
      WIKIBASE_MAPPING.itemClasses.flatMap((g, gi) =>
        g.members.map((m, mi) => [`${g.group}:${m.key}`, `Q${gi * 100 + mi + 1}`]),
      ),
    ),
    bindings: { csid: "cs:language:Q35668", qid: "Q35668", class: "Q1" },
  };

  it("declares every query the design points at, and no orphans", () => {
    const onDisk = fs
      .readdirSync(QUERIES_DIR)
      .filter((f) => f.endsWith(".rq"))
      .sort();
    // The US-2 fixtures are the identity + licence ones; US-3's hard slice added five
    // more. Both halves are compared against what the MAPPING references rather than
    // against a list kept here, so a fixture nothing points at is an orphan and a
    // declared query with no file is a dead reference — in either direction.
    const declared = referencedQueries();
    for (const relative of declared) {
      expect(fs.existsSync(path.join(REPO_ROOT, relative)), relative).toBe(true);
    }
    expect(onDisk).toEqual(declared.map((q) => path.basename(q)).sort());
    for (const fixture of FIXTURES) expect(onDisk).toContain(fixture);
  });

  it("only names properties and class items the registry declares", () => {
    for (const fixture of FIXTURES) {
      const text = loadWikibaseQuery(fixture);
      for (const [, key] of text.matchAll(/\{\{P:([^}]+)\}\}/g)) {
        expect(wikibaseProperty(key), `${fixture}: ${key}`).toBeDefined();
      }
      for (const [, token] of text.matchAll(/\{\{Q:([^}]+)\}\}/g)) {
        const [group, key] = token.split(":");
        const declared = itemClassGroup(group);
        expect(declared, `${fixture}: ${group}`).toBeDefined();
        expect(
          declared!.members.some((m) => m.key === key),
          `${fixture}: ${token}`,
        ).toBe(true);
      }
    }
  });

  it("renders to text with no placeholder left behind", () => {
    for (const fixture of FIXTURES) {
      const rendered = renderWikibaseQuery(loadWikibaseQuery(fixture), ID_MAP);
      expect(rendered, fixture).not.toContain("{{");
      expect(rendered, fixture).toContain(sparqlPrefixes(ID_MAP.concept));
      expect(rendered, fixture).toMatch(/SELECT DISTINCT/);
    }
  });

  it("fails loudly on an id the deployment does not have", () => {
    expect(() =>
      renderWikibaseQuery("wdt:{{P:no-such-property}}", { ...ID_MAP, bindings: {} }),
    ).toThrow(/no P id for no-such-property/);
    expect(() =>
      renderWikibaseQuery("{{V:missing}}", { ...ID_MAP, bindings: {} }),
    ).toThrow(/no V id for missing/);
  });

  it("selects the tiers the licence partitions declare, and excludes the rest", () => {
    const partitions = WIKIBASE_MAPPING.licenceModel.partitions;
    const tierTokens = (tiers: readonly string[]) =>
      [...tiers].map((t) => `licence-tier:${t}`).sort();

    const core = queryClassPlaceholders(
      loadWikibaseQuery("permissive-core-statements.rq"),
    );
    expect(core.selected.sort()).toEqual(tierTokens(partitions["permissive-core"].tiers));
    expect(core.excluded).toEqual([]);

    const restricted = queryClassPlaceholders(
      loadWikibaseQuery("restricted-statements.rq"),
    );
    expect(restricted.selected.sort()).toEqual(tierTokens(partitions["restricted"].tiers));
    // The FILTER NOT EXISTS is what makes the two result sets disjoint.
    expect(restricted.excluded.sort()).toEqual(
      tierTokens(partitions["permissive-core"].tiers),
    );
    // Neither query touches a withheld tier: those are an admission decision.
    for (const tier of partitions["withheld"].tiers) {
      expect([...core.selected, ...restricted.selected, ...restricted.excluded]).not.toContain(
        `licence-tier:${tier}`,
      );
    }
  });

  it("matches the RDF projection it queries against", () => {
    // `infra/wikibase_rdf.py` does not rdf:type statement nodes, so a query that
    // matched `a wikibase:Statement` would return nothing on the live instance.
    const rdf = fs.readFileSync(path.join(REPO_ROOT, "infra/wikibase_rdf.py"), "utf8");
    expect(rdf).toContain("prov#wasDerivedFrom");
    expect(rdf).toContain("NS_REFERENCE_PROP");
    for (const fixture of ["permissive-core-statements.rq", "restricted-statements.rq"]) {
      const text = loadWikibaseQuery(fixture);
      expect(text, fixture).toContain("prov:wasDerivedFrom");
      expect(text, fixture).toContain("wikibase:rank");
      expect(text, fixture).not.toContain("wikibase:Statement");
    }
  });
});
