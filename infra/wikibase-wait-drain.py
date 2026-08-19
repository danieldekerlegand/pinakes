"""Wait until the updater has projected every pending change, and time it (US-2).

Completion is `updater checkpoint >= newest RecentChanges id`, not "the triple count
stopped moving". The latter reads as finished every time the updater pauses on a
QLever retry, which during the US-2 import it does repeatedly — measuring the drain
that way under-reports it by minutes.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from wikibase_client import Wikibase, sparql_rows  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "build" / "wikibase-us2" / "updater-drain.json"


def checkpoint(container: str) -> int:
    result = subprocess.run(
        ["docker", "exec", container, "cat", "/state/recentchanges.json"],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        return 0
    try:
        return int(json.loads(result.stdout)["rcid"])
    except (json.JSONDecodeError, KeyError, ValueError):
        return 0


def newest_change(wikibase: Wikibase) -> int:
    result = wikibase.call(
        {
            "action": "query",
            "list": "recentchanges",
            "rcnamespace": "120|122",
            "rclimit": "1",
            "rcdir": "older",
            "rcprop": "ids",
        }
    )
    changes = result.get("query", {}).get("recentchanges", [])
    return int(changes[0]["rcid"]) if changes else 0


def triples() -> int:
    rows = sparql_rows("SELECT (COUNT(*) AS ?count) WHERE { ?s ?p ?o }")
    return int(rows[0]["count"]["value"]) if rows else 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--container", default="pinakes-wikibase-updater-1")
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--interval", type=float, default=10)
    parser.add_argument("--timeout", type=float, default=7200)
    parser.add_argument("--label", default="drain")
    args = parser.parse_args()

    wikibase = Wikibase()
    wikibase.login()

    started = time.monotonic()
    start_rcid, start_triples = checkpoint(args.container), triples()
    target = newest_change(wikibase)
    while True:
        current, now = checkpoint(args.container), triples()
        elapsed = time.monotonic() - started
        print(f"{elapsed:7.0f}s rcid={current}/{target} triples={now}", flush=True)
        if current >= target:
            break
        if elapsed > args.timeout:
            raise SystemExit(f"updater did not drain within {args.timeout:.0f}s (rcid={current}/{target})")
        # The target moves if anything else is writing; re-read rather than assume.
        target = max(target, newest_change(wikibase))
        time.sleep(args.interval)

    elapsed = time.monotonic() - started
    end_triples = triples()
    metrics = {
        "label": args.label,
        "changes_drained": target - start_rcid,
        "start_rcid": start_rcid,
        "end_rcid": target,
        "drain_seconds": round(elapsed, 3),
        "changes_per_second": round((target - start_rcid) / elapsed, 2) if elapsed else None,
        "triples_before": start_triples,
        "triples_after": end_triples,
        "triples_per_second": round((end_triples - start_triples) / elapsed, 1) if elapsed else None,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
