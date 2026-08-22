"""Create the property ontology `contracts/wikibase-mapping.json` declares (121 US-3).

A deployment mints its own `P<n>` and `Q<n>`, so an ontology built by hand in the UI is
a deployment that cannot be reproduced: the second one gets different ids for different
labels in a different order, and every query, import script and downstream fixture is
then written against one machine. This script is the alternative — the ontology is
*derived* from the contract, so a fresh instance reaches an EQUIVALENT ontology every
time and the mapping cannot silently disagree with what the store actually holds.

Equivalent, not identical. `P<n>`/`Q<n>` are deployment-local handles
(`knownLimitations.entity-id-not-csid`), and two empty instances will assign different
ones. What must match is the SHAPE: the same property keys with the same labels and
datatypes, and the same class items with the same labels and descriptions. That is what
{@link fingerprint} digests, and it is computed from what an instance actually holds
rather than from the plan that was sent to it — a fingerprint of the plan would agree
with itself no matter what the store did with it.

The confidence-class items carry their rubric prior as a `confidence` snak read from
`contracts/confidence-rubric.json` AT WRITE TIME. The prior is deliberately not copied
into the mapping document: the rubric is its single source of truth (CLAUDE.md forbids
hard-coding a confidence literal), and a bootstrap that reads it is the only form that
cannot go stale.

Run:
  python3 infra/wikibase-bootstrap-ontology.py                 # against the live stack
  python3 infra/wikibase-bootstrap-ontology.py --dry-run       # print the plan, no network
  python3 infra/wikibase-bootstrap-ontology.py --self-test     # reproducibility, no network
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from wikibase_client import (  # noqa: E402
    DEFAULT_CONCEPT,
    Wikibase,
    claim,
    quantity_value,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = REPO_ROOT / "contracts"
OUT_DIR = REPO_ROOT / "build" / "wikibase-us3"
ARTIFACT = OUT_DIR / "ontology.json"


# ── the plan ─────────────────────────────────────────────────────────────────


def load_contract(name: str) -> dict[str, Any]:
    return json.loads((CONTRACTS / name).read_text(encoding="utf-8"))


#: Wikibase's per-language description limit. A description longer than this is stored
#: truncated, so the PLAN has to carry the truncated form: otherwise the planned
#: fingerprint and the one read back off the instance disagree for a reason that is not
#: drift, and the check that guards against real drift gets switched off.
DESCRIPTION_LIMIT = 250


def clamp_description(text: str) -> str:
    return text if len(text) <= DESCRIPTION_LIMIT else text[: DESCRIPTION_LIMIT - 1] + "…"


def ontology_plan(
    mapping: dict[str, Any] | None = None, rubric: dict[str, Any] | None = None
) -> dict[str, Any]:
    """Every property and class item the mapping declares, in creation order.

    Properties come first because a class item's own statements are written with them
    (the confidence prior), and creation order is the contract's order so a diff of two
    runs is readable.
    """
    mapping = mapping if mapping is not None else load_contract("wikibase-mapping.json")
    rubric = rubric if rubric is not None else load_contract("confidence-rubric.json")

    properties = [
        {"key": entry["key"], "label": entry["label"], "datatype": entry["datatype"]}
        for entry in mapping["properties"]
    ]

    confidence_home = mapping["provenance"]["confidenceRubricHome"]
    items: list[dict[str, Any]] = []
    for group in mapping["itemClasses"]:
        for member in group["members"]:
            item: dict[str, Any] = {
                "group": group["group"],
                "key": member["key"],
                "label": member["label"],
                "description": clamp_description(member["description"]),
                "statements": [],
            }
            if group["group"] == confidence_home["itemClassGroup"]:
                # The prior is READ from the rubric here, never mirrored into the
                # mapping document. `classes[key].prior` is the one place it lives.
                prior = rubric["classes"][member["key"]]["prior"]
                item["statements"].append(
                    {"property": confidence_home["valueProperty"], "quantity": prior}
                )
            items.append(item)

    return {
        "mappingVersion": mapping["version"],
        "properties": properties,
        "items": items,
    }


def fingerprint(properties: list[dict[str, str]], items: list[dict[str, Any]]) -> str:
    """A digest of the ontology's SHAPE — labels, datatypes, descriptions; never ids.

    Sorted, so creation order cannot change the answer, and rendered as tab-separated
    lines so a mismatch can be diffed by eye from the two `lines` lists.
    """
    return hashlib.sha256("\n".join(fingerprint_lines(properties, items)).encode()).hexdigest()


def fingerprint_lines(properties: list[dict[str, str]], items: list[dict[str, Any]]) -> list[str]:
    lines = [f"property\t{p['key']}\t{p['label']}\t{p['datatype']}" for p in properties]
    lines += [
        f"item\t{i['group']}\t{i['key']}\t{i['label']}\t{i['description']}" for i in items
    ]
    return sorted(lines)


# ── applying it ──────────────────────────────────────────────────────────────


class Bootstrap:
    """Create-or-reuse, by label. The idempotence the artifact's stability rests on."""

    def __init__(self, wikibase: Any) -> None:
        self.wikibase = wikibase
        self.created: dict[str, int] = {"properties": 0, "items": 0}
        self.reused: dict[str, int] = {"properties": 0, "items": 0}

    def ensure_property(self, label: str, datatype: str) -> str:
        existing = self.wikibase.search_entity(label, "property")
        if existing is not None:
            self.reused["properties"] += 1
            return existing
        entity = self.wikibase.edit_entity(
            {"labels": {"en": {"language": "en", "value": label}}, "datatype": datatype},
            new="property",
        )
        self.created["properties"] += 1
        return entity["id"]

    def ensure_item(self, label: str, description: str, claims: list[dict[str, Any]]) -> str:
        existing = self.wikibase.search_entity(label, "item")
        if existing is not None:
            self.reused["items"] += 1
            return existing
        payload: dict[str, Any] = {
            "labels": {"en": {"language": "en", "value": label}},
            "descriptions": {"en": {"language": "en", "value": description}},
        }
        if claims:
            payload["claims"] = claims
        entity = self.wikibase.edit_entity(payload, new="item")
        self.created["items"] += 1
        return entity["id"]


def apply_plan(wikibase: Any, plan: dict[str, Any], concept: str) -> dict[str, Any]:
    """Create everything the plan declares and return the deployment's id map.

    The returned `properties` / `items` tables are exactly the shape
    `renderWikibaseQuery` (scripts/wikibase-roundtrip.ts) substitutes into the committed
    `.rq` fixtures, so the queries this run proves are the queries the contract holds.
    """
    bootstrap = Bootstrap(wikibase)
    properties: dict[str, str] = {}
    for entry in plan["properties"]:
        properties[entry["key"]] = bootstrap.ensure_property(entry["label"], entry["datatype"])

    items: dict[str, str] = {}
    for entry in plan["items"]:
        claims = [
            claim(properties[statement["property"]], quantity_value(statement["quantity"]))
            for statement in entry["statements"]
        ]
        items[f"{entry['group']}:{entry['key']}"] = bootstrap.ensure_item(
            entry["label"], entry["description"], claims
        )

    return {
        "concept": concept,
        "generatedBy": "infra/wikibase-bootstrap-ontology.py",
        "generatedFrom": "contracts/wikibase-mapping.json",
        "mappingVersion": plan["mappingVersion"],
        "properties": properties,
        "items": items,
        "created": bootstrap.created,
        "reused": bootstrap.reused,
    }


def observed_shape(
    wikibase: Any, plan: dict[str, Any], ids: dict[str, Any]
) -> tuple[list[dict[str, str]], list[dict[str, Any]]]:
    """Read the ontology BACK out of the instance, as the instance actually holds it.

    The fingerprint is computed from this, not from the plan: a digest of what was sent
    would match itself even if the store had silently rejected half of it.
    """
    property_ids = [ids["properties"][entry["key"]] for entry in plan["properties"]]
    item_ids = [ids["items"][f"{entry['group']}:{entry['key']}"] for entry in plan["items"]]
    entities = wikibase.get_entities(property_ids, props="info|labels|datatype")
    entities.update(wikibase.get_entities(item_ids, props="info|labels|descriptions"))

    def term(entity_id: str, field: str) -> str:
        return entities.get(entity_id, {}).get(field, {}).get("en", {}).get("value", "")

    properties = [
        {
            "key": entry["key"],
            "label": term(ids["properties"][entry["key"]], "labels"),
            "datatype": entities.get(ids["properties"][entry["key"]], {}).get("datatype", ""),
        }
        for entry in plan["properties"]
    ]
    items = [
        {
            "group": entry["group"],
            "key": entry["key"],
            "label": term(ids["items"][f"{entry['group']}:{entry['key']}"], "labels"),
            "description": term(
                ids["items"][f"{entry['group']}:{entry['key']}"], "descriptions"
            ),
        }
        for entry in plan["items"]
    ]
    return properties, items


# ── the offline instance, for the reproducibility proof ──────────────────────


class FakeWikibase:
    """An in-memory stand-in for the API surface {@link Bootstrap} uses.

    It exists so the reproducibility claim — *a second bootstrap onto an empty instance
    produces an equivalent ontology* — is checkable by the merge gate, which has no
    Docker. It mints ids the way Wikibase does (monotonic, creation-ordered, never
    imposed) and enforces the label uniqueness Wikibase enforces on properties, so the
    two failure modes that would break equivalence are both reachable here.

    `start_at` shifts the id sequence: an instance that has already been used for
    something else assigns different numbers to the same ontology, which is exactly the
    difference the equivalence rule has to tolerate.
    """

    def __init__(self, start_at: int = 1) -> None:
        self.entities: dict[str, dict[str, Any]] = {}
        self._next = {"property": start_at, "item": start_at}

    def login(self, *_args: Any, **_kwargs: Any) -> None:  # pragma: no cover - parity
        return None

    def search_entity(self, label: str, entity_type: str) -> str | None:
        for entity_id, entity in self.entities.items():
            if entity["_type"] != entity_type:
                continue
            if entity.get("labels", {}).get("en", {}).get("value") == label:
                return entity_id
        return None

    def edit_entity(self, data: dict[str, Any], entity_id: str | None = None, new: str | None = None) -> dict[str, Any]:
        entity_type = new or "item"
        prefix = "P" if entity_type == "property" else "Q"
        if entity_id is None:
            label = data.get("labels", {}).get("en", {}).get("value", "")
            if entity_type == "property" and self.search_entity(label, "property") is not None:
                raise RuntimeError(f"duplicate property label {label}")
            entity_id = f"{prefix}{self._next[entity_type]}"
            self._next[entity_type] += 1
        stored = {**data, "id": entity_id, "_type": entity_type}
        self.entities[entity_id] = stored
        return stored

    def get_entities(self, ids: list[str], props: str = "info|labels|claims") -> dict[str, Any]:
        return {entity_id: self.entities[entity_id] for entity_id in ids if entity_id in self.entities}


def self_test(plan: dict[str, Any]) -> dict[str, Any]:
    """Bootstrap three empty instances and one warm one; compare what they hold.

    Four claims, checked in one place:

      * every EMPTY instance reaches the same ontology shape (`equivalent`);
      * two instances that start from the same empty state reach the same ids
        (`identicalIdsFreshPair`) — creation order is the contract's order, which is
        what makes "a fresh deployment reaches the same property ids" true rather than
        lucky. The live run in `infra/measure-wikibase-us3.sh` observes the same thing
        against real MediaWiki;
      * an instance that has already minted entities for something else reaches
        DIFFERENT ids for the same ontology (`identicalIdsOffsetPair`), which is why
        equivalence is defined on the shape and never on the ids;
      * a second run against an instance that already has the ontology creates nothing
        and returns the same ids (`warmRerun`) — the idempotence the artifact's
        stability rests on.
    """
    instances = []
    for name, start_at in (("alpha", 1), ("beta", 1), ("gamma", 5000)):
        store = FakeWikibase(start_at=start_at)
        ids = apply_plan(store, plan, concept=f"http://{name}.invalid")
        properties, items = observed_shape(store, plan, ids)
        instances.append(
            {
                "instance": name,
                "startedAt": start_at,
                "created": ids["created"],
                "reused": ids["reused"],
                "fingerprint": fingerprint(properties, items),
                "ids": {"properties": ids["properties"], "items": ids["items"]},
                "store": store,
                "lines": fingerprint_lines(properties, items),
            }
        )

    alpha, beta, gamma = instances
    warm_ids = apply_plan(alpha["store"], plan, concept="http://alpha.invalid")

    shapes = [set(instance["lines"]) for instance in instances]
    differences = sorted(set().union(*shapes) - set.intersection(*shapes))
    return {
        "plan": {
            "properties": len(plan["properties"]),
            "items": len(plan["items"]),
            "fingerprint": fingerprint(plan["properties"], plan["items"]),
        },
        "instances": [
            {k: v for k, v in instance.items() if k not in {"store", "lines"}}
            for instance in instances
        ],
        "equivalent": len({instance["fingerprint"] for instance in instances}) == 1,
        "identicalIdsFreshPair": alpha["ids"] == beta["ids"],
        "identicalIdsOffsetPair": alpha["ids"] == gamma["ids"],
        "differences": differences,
        "warmRerun": {
            "created": warm_ids["created"],
            "reused": warm_ids["reused"],
            "sameIds": warm_ids["properties"] == alpha["ids"]["properties"]
            and warm_ids["items"] == alpha["ids"]["items"],
        },
    }


# ── CLI ──────────────────────────────────────────────────────────────────────


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default=None, help="MediaWiki api.php (default: the local stack)")
    parser.add_argument("--concept", default=DEFAULT_CONCEPT)
    parser.add_argument("--out", default=str(ARTIFACT))
    parser.add_argument("--dry-run", action="store_true", help="print the plan; touch no network")
    parser.add_argument("--self-test", action="store_true", help="prove reproducibility offline")
    args = parser.parse_args()

    plan = ontology_plan()

    if args.self_test:
        verdict = self_test(plan)
        print(json.dumps(verdict, indent=2, sort_keys=True))
        ok = verdict["equivalent"] and verdict["warmRerun"]["created"] == {"properties": 0, "items": 0}
        sys.exit(0 if ok else 1)

    if args.dry_run:
        print(
            json.dumps(
                {
                    "mappingVersion": plan["mappingVersion"],
                    "properties": plan["properties"],
                    "items": plan["items"],
                    "fingerprint": fingerprint(plan["properties"], plan["items"]),
                },
                indent=2,
            )
        )
        return

    wikibase = Wikibase(**({"api": args.api} if args.api else {}), concept=args.concept)
    wikibase.login()
    ids = apply_plan(wikibase, plan, concept=args.concept)
    properties, items = observed_shape(wikibase, plan, ids)
    ids["fingerprint"] = fingerprint(properties, items)
    ids["plannedFingerprint"] = fingerprint(plan["properties"], plan["items"])

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(ids, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    print(
        f"bootstrap: {len(ids['properties'])} properties, {len(ids['items'])} class items "
        f"({ids['created']['properties']} + {ids['created']['items']} created, "
        f"{ids['reused']['properties']} + {ids['reused']['items']} reused) → {out}"
    )
    print(f"bootstrap: fingerprint {ids['fingerprint']}")
    if ids["fingerprint"] != ids["plannedFingerprint"]:
        print("bootstrap: FAIL — the instance does not hold the ontology the contract declares")
        sys.exit(1)


if __name__ == "__main__":
    main()
