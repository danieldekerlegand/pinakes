#!/usr/bin/env bash
# .chief/verify.sh — pinakes merge gate. Path-scoped: run only the checks a branch's diff needs,
# and skip a check gracefully if its toolchain isn't installed. Return 0 = allow merge, non-zero = block.
#
# The repo is one Python service + one React client (docs/archive/UNIFIED-PROJECT-PLAN.md §5/§7). The
# TypeScript half is the client, the contracts, and the repo tooling under `scripts/`; the Python
# half is the `engine/` package and the `services/api` FastAPI service that serves everything.
# `contracts/parity/` is the frozen Express baseline the Python service is still graded against
# (`contracts/parity/README.md`), and it IS that service's route catalog — so a change there is a
# change to the Python half.
#
# Everything here is read-only and cheap (whole gate: a couple of minutes), so the scoping is about signal,
# not runtime — a failure names the half that broke.
#
# Note: the TypeScript check below is a hard gate (fail on any tsc error). The legacy pre-cutover
# baseline was retired by chief/104-legacy-tsc-cleanup; a clean typecheck is required going forward.
set -uo pipefail

# --- roadmap truth guard -----------------------------------------------------
# UNCONDITIONAL and first: not path-scoped, not skipped on an empty diff. The
# property it defends is ROADMAP.md vs tasks/chief/completed/ — a property of the
# TREE rather than of the diff — and the rot it catches happens on branches that
# touch neither file. Three legs: COVERAGE (every completed tasklist is named by
# its FULL stem, in the roadmap or in the generated ledger), STALE (no row marked
# open names a tasklist that has merged) and PARK (a parked tasklist reads as
# PARKED at every mention). Fully local and milliseconds; where it cannot measure
# it SKIPs LOUDLY rather than passing quietly. A row that legitimately outlives
# the tasklist beneath it goes in scripts/roadmap-truth-allow.txt saying what
# REMAINS — that file is not a silencer, and a row merely out of date gets fixed.
echo "verify: roadmap truth — ROADMAP.md vs tasks/chief/completed/ (coverage · stale · park)"
bash scripts/check-roadmap-truth.sh \
  || { echo "verify: roadmap-truth guard (see above)"; exit 1; }

# Default so the gate is runnable by hand (`.chief/verify.sh`) exactly as the driver runs it.
base="${CHIEF_BASE_BRANCH:-main}"
changed="$(git diff --name-only "$base"...HEAD)"
[ -z "$changed" ] && { echo "verify: no diff vs $base"; exit 0; }

# --- documentation link gate -------------------------------------------------
# Every local doc reference must resolve. RATCHET, not a wall: it compares this
# branch against the base and blocks only a REGRESSION, so pre-existing rot is
# retired deliberately instead of blocking every merge from day one. Local refs
# only — an external URL checker fails for network reasons, and a gate that fails
# for reasons unrelated to the change is a gate that gets switched off.
# Set CHIEF_VERIFY_DOCLINKS=0 to skip while iterating.
if [ "${CHIEF_VERIFY_DOCLINKS:-1}" = 1 ] \
   && echo "$changed" | grep -qE '\.md$|^docs/' \
   && [ -f scripts/check-doc-links.mjs ] && command -v node >/dev/null 2>&1; then
  node scripts/check-doc-links.mjs --ratchet --base "${CHIEF_BASE_BRANCH:-main}" \
    || { echo "verify: doc-link regression (see above)"; exit 1; }
fi


fail=0
# CHIEF_VERIFY_DRY_RUN=1 prints the plan without executing it — so you can check what a given
# diff actually selects (`CHIEF_VERIFY_DRY_RUN=1 CHIEF_BASE_BRANCH=<sha> .chief/verify.sh`)
# without paying for the run. Scoping you can't inspect is scoping nobody trusts.
dry="${CHIEF_VERIFY_DRY_RUN:-}"
run(){ echo "== $* =="; [ -n "$dry" ] && return 0; "$@" || { echo "FAIL: $*"; fail=1; }; }
# touched <extended-regex> — did the diff touch a matching path?
touched(){ printf '%s\n' "$changed" | grep -qE "$1"; }

# The language-neutral contract sources (contracts/*.json, NOT contracts/parity/*.json) and the
# bindings scripts/gen-contract-bindings.ts emits from them. Both halves of the stack consume the
# generated side, so this set selects the drift gate AND both languages' suites below.
CONTRACT_SRC_RE='^contracts/[^/]+\.json$'
CONTRACT_GEN_RE="$CONTRACT_SRC_RE|^contracts/generated/|^contracts/python/|^scripts/gen-contract-bindings\.ts$"

# This repo's chief program uses bun; fall back to npm. No script here takes an argument any
# more (the last one was the scoped `test contracts/parity` run), so there is no `--` to thread.
if command -v bun >/dev/null; then RUN="bun run"
elif command -v npm >/dev/null; then RUN="npm run"
else RUN=""; fi

# ---------------------------------------------------------------- TypeScript / client half

# `bun run check` is `tsc -p web/tsconfig.json`, which covers web/ + contracts/.
# scripts/ has its OWN tsconfig and is NOT in that project — typecheck it separately, or a
# broken generator (scripts/export-for-engine.ts) sails through.
if touched '\.tsx?$'; then
  if [ -n "$RUN" ]; then
    run $RUN check
    touched '^scripts/' && run $RUN check:scripts
  else
    echo "skip: no bun/npm for tsc"
  fi
fi

# Vitest. Any TS change runs the whole suite (~11s). `contracts/parity/` no longer carries any
# TypeScript — the replay harness retired with the Express app it replayed against (80-cutover
# US-2) — so a parity-only change selects the PYTHON suite below and nothing here. Scoping a
# vitest run at it would fail on "no test files found", which is a red gate reporting nothing.
#
# A neutral contract source edited WITHOUT regenerating ships no TS at all, yet it is exactly the
# case the contract tests (and the drift gate below) exist to catch — so it runs the suite too.
if touched '\.tsx?$' || touched "$CONTRACT_SRC_RE"; then
  if [ -z "$RUN" ]; then echo "skip: no bun/npm for vitest"
  else run $RUN test; fi
fi

# ---------------------------------------------------------------- Python half

# `uv run --all-packages` syncs the root workspace venv itself, so there is no separate sync step.
# It must be --all-packages, not --project <member>: the root pytest.ini's testpaths span BOTH
# suites regardless of which project is selected, so a single-project env dies collecting the
# other one on a cold checkout. Scope a run with a path argument instead.
PY_ROOT_CONFIG='^(pyproject\.toml|uv\.lock|pytest\.ini)$'
# `pinakes-contracts` (contracts/python/) is a workspace dependency of BOTH Python members, and its
# modules are generated from contracts/*.json — a source edit is a Python source edit, imported at
# module scope by pinakes_engine.schema.headers / .confidence. So both suites run for either.
PY_CONTRACTS="$CONTRACT_SRC_RE|^contracts/python/"
py_engine=0; py_api=0
touched "^engine/|$PY_CONTRACTS|$PY_ROOT_CONFIG" && py_engine=1
# contracts/parity/openapi.json IS the service's 501 catalog — it changes what the app registers.
touched "^services/api/|^contracts/parity/|$PY_CONTRACTS|$PY_ROOT_CONFIG" && py_api=1

if [ "$py_engine" -eq 1 ] || [ "$py_api" -eq 1 ]; then
  if ! command -v uv >/dev/null; then
    echo "skip: no uv for Python suites"
  else
    PYTEST=(uv run --all-packages pytest -q -p no:cacheprovider)
    # -p no:cacheprovider: keep the gate from writing .pytest_cache into a clean worktree.
    if [ "$py_engine" -eq 1 ]; then
      run uv run --directory engine --all-packages ruff check .
      run uv run --directory engine --all-packages mypy src
      run "${PYTEST[@]}" engine/tests
    fi
    if [ "$py_api" -eq 1 ]; then
      run "${PYTEST[@]}" services/api/tests
      run uv run --all-packages ruff check services/api
      # mypy resolves its `files =` against cwd, not the config file, so point uv at the member
      # directory (`--directory`, not `--project`) or it dies with "Missing target module".
      run uv run --directory services/api --all-packages mypy
    fi
  fi
fi

# ---------------------------------------------------------------- Cross-cutting

# Contract-bindings drift guard (40-contracts-codegen US-2). `contracts/*.json` is the
# language-neutral source of truth and BOTH languages consume generated bindings, so a source
# edited without `npm run gen:contracts` — or a hand-edited generated file — must block the merge.
# Unlike the registry mirror below this needs no sibling checkout: everything it compares is in
# this tree, so it never skips and is a hard gate. Read-only (`--check` writes nothing).
if touched "$CONTRACT_GEN_RE"; then
  if [ -z "$RUN" ]; then echo "skip: contract bindings (no runner)"
  else run $RUN check:contracts; fi
fi

# koine registry-mirror drift guard, when the mirror or anything registry-shaped changed.
# The guard reads the AUTHORITATIVE registry out of a sibling koine checkout
# ($KOINE_ROOT, else ~/Development/koine — same resolution as scripts/regen-registry-mirror.ts).
# When that checkout is absent the script exits 1 with "koine source file not found", which is
# indistinguishable from real drift, so probe for it first and skip: a check that cannot run
# produces no signal, and a gate that hard-fails on every machine without koine is a gate
# everyone learns to ignore. Present-but-drifted still fails, which is the case that matters.
if touched 'registry|predicate-mapping|canonical-schema'; then
  koine_src="${KOINE_ROOT:-$HOME/Development/koine}/registry/predicate-mapping.json"
  if [ -z "$RUN" ]; then echo "skip: registry-mirror (no runner)"
  elif [ ! -f "$koine_src" ]; then echo "skip: registry-mirror (no koine checkout at $koine_src — set KOINE_ROOT)"
  else run $RUN check:registry-mirror; fi
fi

# JSON config/data must parse. Test fixtures are exempt: some are malformed ON PURPOSE
# (engine/tests/fixtures/wikidata/sample-dump.json carries a truncated line to exercise the
# dump reader's bad-record path), and a *moved* fixture would otherwise fail this gate on
# content that never changed.
while IFS= read -r f; do
  [ -f "$f" ] || continue
  echo "== json parse $f =="
  [ -n "$dry" ] && continue
  python3 -c "import json,sys; json.load(open(sys.argv[1]))" "$f" 2>/dev/null || { echo "FAIL: invalid JSON $f"; fail=1; }
done < <(printf '%s\n' "$changed" | grep -E '\.json$' | grep -vE '(^|/)(tests?|__tests__)/.*fixtures?/|(^|/)fixtures?/')

[ "$fail" -eq 0 ] && echo "verify: PASS" || echo "verify: FAIL"
exit $fail
