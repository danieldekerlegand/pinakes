"""Bulk-export the whole Wikibase as N-Triples, for a QLever index rebuild (US-2).

This is the *other* half of the query-service story US-1 recorded: the updater is the
incremental path, and this is the one its runbook names as the recovery path — "rebuild
QLever from a fresh RDF export; do not repair it in place". US-2 measures both, because
the incremental path turns out to be the slower of the two by a wide margin and a
decision taken on the incremental number alone would be taken on the wrong number.

It projects with `wikibase_rdf.entity_triples`, the same function the updater uses, so a
rebuilt index cannot silently disagree with what the updater would have written.

Run: python3 infra/wikibase-export-rdf.py --out build/wikibase-us2/store.nt
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from wikibase_client import DEFAULT_CONCEPT, Wikibase  # noqa: E402
from wikibase_rdf import entity_triples  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "build" / "wikibase-us2" / "store.nt"

#: `wbgetentities` caps at 50 ids per call for non-privileged users.
BATCH = 50


def all_entity_ids(wikibase: Wikibase, namespace: int, prefix: str) -> list[str]:
    """Every entity page in a namespace, paged — `allpages` is the only complete list."""
    ids: list[str] = []
    values = {"action": "query", "list": "allpages", "apnamespace": str(namespace), "aplimit": "500"}
    while True:
        result = wikibase.call(values)
        for page in result.get("query", {}).get("allpages", []):
            entity_id = page["title"].split(":", 1)[-1]
            if entity_id.startswith(prefix) and entity_id[1:].isdigit():
                ids.append(entity_id)
        continuation = result.get("continue", {}).get("apcontinue")
        if not continuation:
            return ids
        values = {**values, "apcontinue": continuation}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--concept", default=DEFAULT_CONCEPT)
    args = parser.parse_args()

    wikibase = Wikibase(concept=args.concept)
    wikibase.login()

    started = time.monotonic()
    ids = all_entity_ids(wikibase, 120, "Q") + all_entity_ids(wikibase, 122, "P")
    print(f"exporting {len(ids)} entities", flush=True)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    triples = 0
    # Reference nodes are content-addressed and therefore SHARED: two statements citing
    # the same source project the same reference triples. Emitting them once keeps the
    # reported count equal to the count the store will hold after loading, so "did the
    # rebuild get everything?" stays a comparison of two like numbers.
    emitted: set[str] = set()
    with args.out.open("w", encoding="utf-8") as handle:
        for start in range(0, len(ids), BATCH):
            entities = wikibase.call(
                {
                    "action": "wbgetentities",
                    "ids": "|".join(ids[start : start + BATCH]),
                    "props": "info|labels|descriptions|aliases|claims",
                    "languages": "*",
                }
            ).get("entities", {})
            for entity in entities.values():
                if "missing" in entity:
                    continue
                for triple in entity_triples(entity):
                    if triple in emitted:
                        continue
                    emitted.add(triple)
                    handle.write(triple + "\n")
                    triples += 1
            print(f"  {min(start + BATCH, len(ids))}/{len(ids)} entities, {triples} triples", flush=True)

    elapsed = time.monotonic() - started
    metrics = {
        "entities": len(ids),
        "triples": triples,
        "seconds": round(elapsed, 3),
        "triples_per_second": round(triples / elapsed, 1) if elapsed else None,
        "path": str(args.out),
    }
    (args.out.parent / "rdf-export-metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
