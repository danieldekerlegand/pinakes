/**
 * Tests for the DBpedia influence additions curation (113 US-2).
 *
 * The builder is pure over in-memory records + an in-memory curated corpus, so these
 * drive it directly — no filesystem, no engine build, no network. What they pin is the
 * conservatism an edge ingest needs: both endpoints must resolve to exactly one
 * curated row, a curated relationship is never re-stated, `wikidata_qid` stays blank
 * (or the write-back would read a subject's second edge as a duplicate), and the
 * share-alike licence rides onto every row.
 */

import { describe, it, expect } from "vitest";
import { extractEdgesFromLexicon } from "./lib/canonical-edges";
import {
  buildInfluenceAdditions,
  pairKey,
  readAcquiredRecords,
  type CuratedNode,
  type ExistingCorpus,
  type InfluenceRecord,
} from "./acquire-dbpedia-influence-additions";

const EMPTY: ExistingCorpus = {
  byQid: new Map(),
  relatedPairs: new Set(),
  usedIds: new Set(),
};

function corpus(
  qids: Record<string, CuratedNode[]>,
  over: Partial<ExistingCorpus> = {},
): ExistingCorpus {
  return { ...EMPTY, byQid: new Map(Object.entries(qids)), ...over };
}

function record(over: Partial<InfluenceRecord> = {}): InfluenceRecord {
  return {
    subjectQid: "Q9581",
    objectQid: "Q9438",
    subjectLabel: "Buddhism",
    objectLabel: "Hinduism",
    sourceUrl: "http://dbpedia.org/resource/Buddhism",
    retrievedAt: "2026-08-19T00:00:00+00:00",
    license: "CC-BY-SA-3.0",
    ...over,
  };
}

const BUDDHISM: CuratedNode = { id: "buddhism", name: "Buddhism", file: "religions.tsv" };
const HINDUISM: CuratedNode = { id: "hinduism", name: "Hinduism", file: "religions.tsv" };

describe("buildInfluenceAdditions", () => {
  it("emits an edge only when BOTH endpoints resolve to one curated row", () => {
    const built = buildInfluenceAdditions(
      [record()],
      corpus({ Q9581: [BUDDHISM], Q9438: [HINDUISM] }),
    );
    expect(built.rows).toHaveLength(1);
    const row = built.rows[0];
    expect([row.source_id, row.source_name]).toEqual(["hinduism", "Hinduism"]);
    expect([row.target_id, row.target_name]).toEqual(["buddhism", "Buddhism"]);
    const [edge] = extractEdgesFromLexicon("cultural-lineages.tsv", Object.keys(row), [Object.values(row)]).edges;
    expect([edge.startId, edge.edgeName, edge.endId]).toEqual(["buddhism", "influenced-by", "hinduism"]);
    expect(row.relationship_type).toBe("influenced");
    expect(built.report.bothEndpointsResolved).toBe(1);
  });

  it("withholds a pair whose subject or object pinakes does not model", () => {
    const onlySubject = buildInfluenceAdditions([record()], corpus({ Q9581: [BUDDHISM] }));
    expect(onlySubject.rows).toEqual([]);
    expect(onlySubject.report.objectUnresolved).toBe(1);

    const onlyObject = buildInfluenceAdditions([record()], corpus({ Q9438: [HINDUISM] }));
    expect(onlyObject.rows).toEqual([]);
    expect(onlyObject.report.subjectUnresolved).toBe(1);

    // A pair with no QID at all never even reaches the resolution step.
    const noQid = buildInfluenceAdditions([record({ objectQid: "" })], EMPTY);
    expect(noQid.report.withBothQids).toBe(0);
    expect(noQid.report.incoming).toBe(1);
  });

  it("withholds an endpoint QID claimed by two curated rows", () => {
    const built = buildInfluenceAdditions(
      [record()],
      corpus({
        Q9581: [BUDDHISM, { id: "buddhism-culture", name: "Buddhism", file: "civilizations.tsv" }],
        Q9438: [HINDUISM],
      }),
    );
    expect(built.rows).toEqual([]);
    expect(built.report.ambiguousEndpoint).toBe(1);
  });

  it("never re-states a relationship the curated corpus already asserts", () => {
    const built = buildInfluenceAdditions(
      [record()],
      corpus(
        { Q9581: [BUDDHISM], Q9438: [HINDUISM] },
        { relatedPairs: new Set([pairKey("hinduism", "buddhism")]) },
      ),
    );
    expect(built.rows).toEqual([]);
    expect(built.report.alreadyRelated).toBe(1);
  });

  it("collapses a pair DBpedia asserts twice (dbo: and dbp: both fire)", () => {
    const built = buildInfluenceAdditions(
      [record(), record()],
      corpus({ Q9581: [BUDDHISM], Q9438: [HINDUISM] }),
    );
    expect(built.rows).toHaveLength(1);
    expect(built.report.duplicatePair).toBe(1);
  });

  it("carries the share-alike licence and leaves wikidata_qid blank", () => {
    const built = buildInfluenceAdditions(
      [
        record(),
        record({ objectQid: "Q748", objectLabel: "Zoroastrianism" }),
      ],
      corpus({
        Q9581: [BUDDHISM],
        Q9438: [HINDUISM],
        Q748: [{ id: "zoroastrianism", name: "Zoroastrianism", file: "religions.tsv" }],
      }),
    );
    expect(built.rows).toHaveLength(2);
    for (const row of built.rows) {
      expect(row.license).toBe("CC-BY-SA-3.0");
      // Stamping the subject's QID would make the SECOND edge of a subject read as
      // a duplicate-qid skip in `buildCultureAdditions`.
      expect(row.wikidata_qid).toBe("");
      expect(row.source_url).toContain("dbpedia.org");
      expect(row.confidence).toBe("80");
      expect(JSON.parse(row.sources)[0]).toContain("CC-BY-SA-3.0");
    }
    expect(built.report.licenses).toEqual({ "CC-BY-SA-3.0": 2 });
    // Names must be unique per pair — the write-back dedups on them.
    expect(new Set(built.rows.map((r) => r.name)).size).toBe(2);
  });

  it("suffixes a minted edge id that collides with an existing row", () => {
    const built = buildInfluenceAdditions(
      [record()],
      corpus(
        { Q9581: [BUDDHISM], Q9438: [HINDUISM] },
        { usedIds: new Set(["cl-dbp-hinduism-buddhism"]) },
      ),
    );
    expect(built.rows[0].id).toBe("cl-dbp-hinduism-buddhism-2");
  });
});

describe("readAcquiredRecords", () => {
  it("reads the adapter's JSONL, lifting the QIDs and the provenance", () => {
    const line = JSON.stringify({
      fields: {
        wikidata_qid: "Q4544975",
        influenced_by_qid: "Q849146",
        subjectLabel: "*Lisp",
        influencedByLabel: "Common Lisp",
        dbpedia_subject: "http://dbpedia.org/resource/*Lisp",
      },
      provenance: {
        source: "dbpedia",
        source_url: "http://dbpedia.org/resource/*Lisp",
        retrieved_at: "2026-08-19T12:39:12.769323+00:00",
        license: "CC-BY-SA-3.0",
      },
    });
    const records = readAcquiredRecords(`${line}\n\n`);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      subjectQid: "Q4544975",
      objectQid: "Q849146",
      license: "CC-BY-SA-3.0",
    });
  });

  it("skips a line that is not a record rather than failing the run", () => {
    expect(readAcquiredRecords("not json\n{}\n")).toHaveLength(1);
  });
});
