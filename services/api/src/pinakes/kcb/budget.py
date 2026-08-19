"""The KFT §7 spend ceiling — what a verified grant's ``budget_units`` buys.

`koine/specs/fine-tuning.md` §7: *"Because fine-tuning is the most expensive
capability class, the ceiling is a hard admission gate: a run whose projected
`cost` (§2, `gpu-seconds`) exceeds the ceiling is rejected before it starts."*
:mod:`pinakes.kcb.grants` verifies the grant that **carries** that ceiling; this
module is what **spends** it, and it is the last thing asked before the
`lugh:agent:finetune` peer is dialed at all — "before it starts" means before the
job leaves this process, not before the first optimizer step.

**Why the manifest's own figure cannot be the gate (FT-E).** `cost.est_units`
(1800 `gpu-seconds`) describes a nominal run and is what a caller gates on
*before* invoking; §7 is explicit that it *"cannot gate a variable-size job whose
data is `fetch`ed lazily"*. So the estimate is computed per job, from the
cardinality the job itself declares:

    units = ceil(rows × epochs × GPU_SECONDS_PER_ROW_EPOCH)

where ``rows`` is summed off the ``dataset.header[]`` copies the job carries
inline — **FT-P**: *"a single `dataset.records[]` asset may hold ten rows or ten
million, so cardinality is not recoverable from the reference … the header's
`recordCount` carries it"*. That inline header exists precisely so the §4.2 gate
and this estimate can run **before any fetch**.

:data:`GPU_SECONDS_PER_ROW_EPOCH` is the same **declared planning constant**
lugh's own admission publishes, not a measurement (this repo commits no training
metrics, and lugh's estimate is the one a run is finally settled against). Two
relying parties reading one rate is what keeps a job admitted here from being
refused there for arithmetic rather than for policy; lugh re-checks the count
when it fetches the file and fails the run if it overruns (§7, FT-P).

**A job whose cardinality is unresolvable is gated on the published figure.** A
job naming only KGP packs carries no ``recordCount`` — a pack id is a reference,
and inventing a row count is exactly the fabrication FT-P exists to replace. The
estimate then falls back to the manifest's own ``cost.est_units``, marked
``basis: published-est-units`` so nobody reads it as a resolved figure. It is the
one number both sides already published for this capability, it is never
*unbounded*, and it keeps the ceiling a gate rather than a suggestion.

**A ceiling is a property of the grant, not of the provider**, so an
``over-budget`` report carries no ``route_to[]`` (KFT §8.1): the repair is a grant
whose ceiling covers the run, or a smaller run — naming another trainer would be
a wrong route, and §8.1 is explicit that *"an empty route is a truthful answer and
a wrong one is worse than none"*. In particular it must never name a cloud
trainer, which would breach the `local-only` egress gate (§4.2) this provider
exists to hold.

**Inert without a ceiling.** No grant (the bus is unenforced, :mod:`grants`), or a
grant with no ``budget_units``, means no gate — an absent ceiling is unbounded,
and only an absent one. Nothing here changes which jobs :func:`~pinakes.kcb.mcp`
already refuses on lugh's envelope.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from pinakes.kcb import registry
from pinakes.kcb.grants import CEILING_KEY, Grant
from pinakes.kcb.manifest import capability, capability_manifest

#: The capability whose admission this ceiling gates, and the meter it counts in
#: (KFT §2/§7) — the same spelling the manifest's `cost.meter` publishes.
FINETUNE_CAPABILITY = "finetune"
COST_METER = "gpu-seconds"

#: The planning rate: `gpu-seconds` one training row costs for one epoch. A
#: declared constant, in step with lugh's `GPU_SECONDS_PER_ROW_EPOCH` — see the
#: module docstring on why two relying parties read one rate.
GPU_SECONDS_PER_ROW_EPOCH = 0.5

#: What a job with no `hyperparams.epochs` is estimated at: one pass over the
#: data, the smallest run that trains anything. lugh estimates against its own
#: resolved trainer config and re-checks on fetch, so this is a floor for the
#: gate rather than a claim about the run.
DEFAULT_EPOCHS = 1.0

#: The ``dataset-jsonl-header`` field the estimate's cardinality comes from (FT-P).
CEILING_COUNT_KEY = "recordCount"

#: :attr:`CostEstimate.basis` — cardinality came off the record headers (FT-P) …
BASIS_DECLARED = "declared-record-count"
#: … or the job declares none, and the manifest's nominal figure gates instead.
BASIS_PUBLISHED = "published-est-units"

#: The §8.1 graded refusal codes this gate mints.
OVER_BUDGET = "over-budget"
MALFORMED_JOB = "malformed-job"


class UnreadableCardinality(ValueError):
    """A ``dataset.header`` whose ``recordCount`` cannot be read as a count.

    Not defaulted to zero and not skipped: the count is what the ceiling is
    checked against, so an unreadable one makes the gate unenforceable, and "an
    estimate nobody can enforce reads exactly like one that fits".
    """


@dataclass(frozen=True, slots=True)
class CostEstimate:
    """The KFT §7 admission-time estimate, in the shape a refusal reports."""

    units: int
    basis: str
    meter: str = COST_METER
    rows: int | None = None
    epochs: float = DEFAULT_EPOCHS
    rate: float = GPU_SECONDS_PER_ROW_EPOCH

    def as_dict(self) -> dict[str, Any]:
        """The report block — ``rows``/``epochs``/``rate`` so a caller can repair."""
        return {
            "meter": self.meter,
            "units": self.units,
            "rows": self.rows,
            "epochs": self.epochs,
            "rate": self.rate,
            "basis": self.basis,
            "estimate": True,
        }


def record_headers(job: Any) -> list[dict[str, Any]]:
    """The inline ``dataset.header`` copies — an array (FT-O), or the bare object.

    KFT §4.1 makes the array positional, one per ``dataset.records[]`` entry, and
    the *"degenerate one-file form"* a single object.
    """
    if not isinstance(job, dict):
        return []
    dataset = job.get("dataset")
    if not isinstance(dataset, dict):
        return []
    header = dataset.get("header")
    if isinstance(header, dict):
        return [header]
    if isinstance(header, list):
        return [entry for entry in header if isinstance(entry, dict)]
    return []


def record_count(job: Any) -> int | None:
    """The job's declared training-row cardinality, or ``None`` (KFT §7, FT-P).

    Summed over the headers that declare one. ``None`` when no header does — a
    KGP-pack job's row count is not recoverable from a reference.
    """
    counts = [
        header[CEILING_COUNT_KEY]
        for header in record_headers(job)
        if header.get(CEILING_COUNT_KEY) is not None
    ]
    if not counts:
        return None
    total = 0
    for count in counts:
        if isinstance(count, bool) or not isinstance(count, int) or count < 0:
            raise UnreadableCardinality(
                f"dataset.header.{CEILING_COUNT_KEY} {count!r} is not a "
                "non-negative integer, so the row count the "
                f"{CEILING_KEY} ceiling would be checked against (KFT §7, FT-P) "
                "cannot be read"
            )
        total += count
    return total



def epochs(job: Any) -> float:
    """``hyperparams.epochs``, or :data:`DEFAULT_EPOCHS`. Never zero or negative."""
    if not isinstance(job, dict):
        return DEFAULT_EPOCHS
    hyperparams = job.get("hyperparams")
    if not isinstance(hyperparams, dict):
        return DEFAULT_EPOCHS
    raw = hyperparams.get("epochs")
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return DEFAULT_EPOCHS
    passes = float(raw)
    if passes != passes or passes <= 0:  # NaN, zero, negative
        return DEFAULT_EPOCHS
    return passes


def published_est_units(manifest: dict[str, Any] | None = None) -> int:
    """The manifest's own ``cost.est_units`` for ``finetune`` — the nominal run."""
    entry = capability(
        FINETUNE_CAPABILITY, capability_manifest() if manifest is None else manifest
    )
    cost = entry.get("cost") if isinstance(entry, dict) else None
    units = cost.get("est_units") if isinstance(cost, dict) else None
    return int(units) if isinstance(units, (int, float)) else 0


def estimate_job_cost(
    job: Any, *, rate: float = GPU_SECONDS_PER_ROW_EPOCH
) -> CostEstimate:
    """The per-job §7 estimate: ``rows × epochs × rate``, else the published figure."""
    rows = record_count(job)
    passes = epochs(job)
    if rows is None:
        return CostEstimate(
            units=published_est_units(),
            basis=BASIS_PUBLISHED,
            epochs=passes,
            rate=rate,
        )
    return CostEstimate(
        units=math.ceil(rows * passes * rate),
        basis=BASIS_DECLARED,
        rows=rows,
        epochs=passes,
        rate=rate,
    )


def _report(code: str, message: str, **extra: Any) -> dict[str, Any]:
    """A graded KFT refusal report, in the shape :mod:`pinakes.kcb.mcp` mints."""
    return {
        "rejected": True,
        "code": code,
        "message": message,
        "provider": registry.LUGH_FINETUNE_IDENTITY,
        **extra,
    }


def ceiling_refusal(job: Any, grant: Grant | None) -> dict[str, Any] | None:
    """The report refusing this job under *grant*'s ceiling, or ``None`` to admit.

    A report rather than a raise, so the one place that knows what a KFT refusal
    costs a caller (:func:`pinakes.kcb.mcp.call_tool`) stays the one place that
    mints it.
    """
    if grant is None or grant.budget_units is None:
        return None
    ceiling = grant.budget_units
    try:
        estimate = estimate_job_cost(job)
    except UnreadableCardinality as exc:
        return _report(
            MALFORMED_JOB,
            f"{exc}.",
            grant=grant.token,
            **{CEILING_KEY: ceiling},
        )
    if grant.admits(estimate.units):
        return None
    return _report(
        OVER_BUDGET,
        f"the admission-time estimate of {estimate.units} {estimate.meter} "
        f"({_basis_phrase(estimate)}) exceeds this grant's {_number(ceiling)}-unit "
        f"{CEILING_KEY} ceiling (KFT §7, FT-E), so the run is rejected before it "
        "starts. Present a grant whose ceiling covers it, or send a smaller job.",
        grant=grant.token,
        cost=estimate.as_dict(),
        **{CEILING_KEY: ceiling},
    )


def _basis_phrase(estimate: CostEstimate) -> str:
    """How the estimate was arrived at, said in words a caller can act on."""
    if estimate.basis == BASIS_DECLARED:
        return (
            f"{estimate.rows} declared training rows × {_number(estimate.epochs)} "
            f"epochs @ {_number(estimate.rate)}"
        )
    return (
        "this capability's published cost.est_units — the job declares no "
        f"dataset.header.{CEILING_COUNT_KEY} to resolve its size from"
    )


def _number(value: float) -> str:
    """``250`` rather than ``250.0`` — a ceiling quoted the way it was issued."""
    return str(int(value)) if float(value).is_integer() else str(value)
