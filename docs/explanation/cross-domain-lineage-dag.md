# Cross-domain lineage DAG

> **Status:** Current · **Updated:** 2026-08-21 · **Owner:** pinakes

`data/source/lexicons/cultural-lineages.tsv` is the curated cross-domain lineage
artifact. It is an edge-first DAG: each row has the shape

```text
{id, source_id, source_name, target_id, target_name, relationship_type,
 time_start?, time_end?, confidence, evidence_types, description, sources, license}
```

`source_id` and `target_id` identify nodes in the corpus. `relationship_type` is
normalised at export to the canonical vocabulary used by the graph:
`DESCENDS_FROM`, `INFLUENCED_BY`, or `DERIVED_FROM`. Time bounds, confidence,
evidence types, citations, and the per-row license remain edge provenance and
qualifiers. Nodes may be languages or cross-domain entities (cuisine, religion,
genetics, and trade); unresolved proto/historical endpoints are retained as
curated residuals rather than fabricated into the published substrate.

The committed coverage snapshot is
[`cross-domain-lineage-coverage.json`](../reference/cross-domain-lineage-coverage.json),
regenerated with `bun run lineage:coverage`. It reports the current counts for
each directed domain pair in cuisine, religion, genetics, trade, and language.
The initial target is **at least 100 cross-domain edges** across those domain
pairs; the current report records the baseline honestly, including unresolved
endpoints that need curation before they can count toward the target.
