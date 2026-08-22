import { describe, expect, it } from "vitest";
import { CURATION_STATUS, migrateSpine } from "./retire-curated-spine";
import type { LanguoidIndexEntry } from "./curated-spine-delta-report";

const entry = (over: Partial<LanguoidIndexEntry> = {}): LanguoidIndexEntry => ({
  glottocode: "abcd1234",
  name: "Published name",
  iso639_3: "pub",
  level: "language",
  parent_glottocode: "fam12345",
  family_glottocode: "fam12345",
  is_isolate: "false",
  region: "Africa",
  countries: "GH",
  latitude: "5",
  longitude: "-1",
  ...over,
});

describe("migrateSpine", () => {
  it("takes published identity and genealogy while preserving every additive cell", () => {
    const [languages] = migrateSpine(
      {
        "families.tsv": [{ id: "family", name: "Family", glottocode: "fam12345" }],
        "languages.tsv": [{
          id: "hand",
          name: "Old name",
          glottocode: "abcd1234",
          iso639_2: "old",
          family_id: "wrong",
          parent_language_id: "",
          region: "Old region",
          countries: "old",
          latitude: "0",
          longitude: "0",
          classification: "old class",
          historical_context: "Only pinakes knows this",
          sources: '["Curated source"]',
        }],
      },
      { "families.tsv": new Set(), "languages.tsv": new Set() },
      [
        entry({ name: "Family", level: "family", iso639_3: "" }),
        entry(),
      ],
    );
    expect(languages.records[0]).toMatchObject({
      name: "Published name",
      glottocode: "abcd1234",
      iso639_2: "pub",
      family_id: "family",
      region: "Africa",
      countries: "GH",
      classification: "fam12345",
      historical_context: "Only pinakes knows this",
      sources: '["Curated source"]',
      curation_status: CURATION_STATUS.INGESTED_OVERLAY,
    });
  });

  it("keeps an unmatched row verbatim and labels the residual curation surface", () => {
    const [languages] = migrateSpine(
      { "languages.tsv": [{ id: "proto", name: "Proto", historical_context: "reconstructed" }] },
      { "languages.tsv": new Set() },
      [],
    );
    expect(languages.unmatched).toBe(1);
    expect(languages.records[0]).toEqual({
      id: "proto",
      name: "Proto",
      historical_context: "reconstructed",
      curation_status: CURATION_STATUS.UNMATCHED,
    });
  });
});
