# Ralph Workflow

> **Status:** Archived · **Updated:** 2026-09-03 · **Owner:** pinakes

> **Archived 2026-09-03. Replaced by Chief** — `.chief/config`, `.chief/verify.sh`,
> `.chief/agent-context.md`, tasklists under `tasks/chief/` (finished ones in
> `tasks/chief/completed/`), runtime state in the gitignored `.chief/state/`. Moved here from
> `docs/guides/`, which held nothing else: a guide is a document you can follow, and this one
> cannot be followed in this repo any more (see the correction below). `scripts/ralph/` is
> still committed, so this stays as the record of how that loop worked rather than being
> deleted — the archive of the `ralphy` tooling Ralph itself replaced is one directory across,
> at [`docs/archive/ralphy/`](./ralphy).

> **Corrected 2026-09-03 — this describes a loop that can no longer be run here.** Ralph's PRD
> library, `tasks/ralph/`, does not exist in this repo; `run-all.sh` reads `$REPO/tasks/ralph`
> and would find nothing. All seven PRDs named under *Dependency order* below were completed
> and their records retired. The autonomous loop this repo actually runs is **Chief**:
> `.chief/config`, `.chief/verify.sh`, `.chief/agent-context.md` and tasklists under
> `tasks/chief/` (finished ones in `tasks/chief/completed/`). The scripts under
> `scripts/ralph/` are still committed and still work mechanically, so this is kept as the
> record of how the loop operated rather than deleted — but it is **not** instructions.
> *(An earlier draft of this correction, written the same day, also claimed
> `docs/archive/ralphy/` did not exist. **That was wrong** — it is committed and holds
> `run-ralphy.sh`, `ralphy-progress.txt`, `ralph-progress.txt` and `completed/`. Corrected
> 2026-09-03 before this file left `docs/guides/`. A correction of record that is itself
> wrong is the worst kind, because it is written in the voice that asks to be believed.)*

pinakes used the **Ralph** long-running-agent loop to work through PRDs autonomously.
It replaced the earlier `ralphy` JSON-tasklist tooling.

> ⚠️ **One git driver at a time.** Never run `run-all.sh` while another driver is mutating the
> same repo — a second `run-all`, **or an interactive Claude/agent session doing checkouts or
> commits**. They share `.git/HEAD` and the working tree, so concurrent drivers corrupt each
> other's commits and branches (this has happened: a merge landed on the wrong branch). `run-all.sh`
> now holds a `scripts/ralph/.run-all.lock` and refuses to start if one is held, but the lock can't
> see an interactive session — so while a loop is running, **don't also ask an assistant to touch
> git in that repo.** Stop the loop first (`Ctrl-C`, or `pkill -f ralph.sh`).

## Layout

```
scripts/ralph/          # still present
  ralph.sh        # the loop: repeatedly feeds an agent prompt until a PRD's stories all pass
  prompt.md       # agent instructions (amp variant)
  CLAUDE.md       # agent instructions (claude variant) + pinakes commands/conventions
  run-all.sh      # multi-PRD orchestrator: seed → loop → verify → merge → retire
  .gitignore      # ignores runtime state: prd.json, progress.txt, .last-branch, archive/, snapshots/
tasks/ralph/            # GONE — the PRD library was retired with the last Ralph run
  <name>.json     # PRD library — one file per feature (the templates)
  completed/      # merged PRD records (stamped with mergedToMain), git-tracked
```

The equivalent under Chief is `tasks/chief/NN-slug.json` + `tasks/chief/completed/`, with
runtime state in the gitignored `.chief/state/`.

A **PRD** is a JSON file: `{ project, branchName, description, userStories: [ { id, title,
description, acceptanceCriteria, passes, notes } ] }`. Stories are listed in priority order; the
agent implements the first `passes: false` story per iteration, then flips it to `true`.

## Run one PRD

`ralph.sh` operates on `scripts/ralph/prd.json` (runtime state, gitignored). Seed it, then loop:

```bash
cp tasks/ralph/data-layer-convergence.json scripts/ralph/prd.json
./scripts/ralph/ralph.sh --tool claude 12      # up to 12 iterations
```

Each iteration runs a fresh agent that: picks the next unfinished story, implements it, runs the
touched workspace's quality checks (see `scripts/ralph/CLAUDE.md`), commits
`feat: [Story ID] - [Story Title]`, sets `passes: true`, and appends to `progress.txt`. The loop
exits when the agent emits `<promise>COMPLETE</promise>`.

## Run everything (recommended)

`run-all.sh` drives all pending PRDs in dependency order — seed → loop → snapshot → **baselined
verify** → merge to `main` → record under `completed/` → retire the template → next PRD branches
from the updated `main`:

```bash
git checkout main                       # must be clean + on main
./scripts/ralph/run-all.sh              # all pending PRDs, in order
./scripts/ralph/run-all.sh graph-app-integration    # just one (or a subset)

AUTO_MERGE_MAIN=0 ./scripts/ralph/run-all.sh ...     # complete but don't merge
RESUME=1          ./scripts/ralph/run-all.sh <name>  # resume a partial run
```

**Dependency order (all seven completed and retired; none of these files is in the tree):**
`data-layer-convergence` → `pinakes-convergence-python` → `graph-app-integration` →
`platform-infra` → `data-acquisition` → `narrative-education` → `speculative`.

### Verification gate

Before merging, `run-all.sh` runs only the checks for the areas the branch changed, **baselined
against `main`** — a check fails only on failures the branch *introduces* (pre-existing breakage on
`main` never blocks a finished branch). Set `STRICT_VERIFY=1` to fail on any failure.

- Web app (`web/`, `contracts/`): `npx tsc --noEmit` + `vitest run <changed specs>`
- pinakes-engine (`engine/`): `mypy src` + `pytest` + `ruff check .`

Chief's equivalent is `.chief/verify.sh`, which is path-scoped the same way and is documented
in the root [`CLAUDE.md`](../../CLAUDE.md). The `server/` leg listed here went with the
80-cutover, and the TypeScript check is now `bun run check` (`tsc -p web/tsconfig.json`) plus
`bun run check:scripts` — a bare `npx tsc --noEmit` finds no project.

## Notes

- `main` stays clean; every PRD ran on its `ralph/<feature>` branch. (Chief uses
  `chief/<NN-slug>`.)
- pinakes-engine is first-party at `engine/`; the same Ralph run committed to both the
  TS app and the Python half. Its **own** `engine/ralph/` (numbered `ralphy` tasklists) is kept
  as a frozen record of the run that built the engine and is not used by any workflow — it is
  declared in `docs/.linkignore` for that reason.
- Requires `jq`, and `ralphy` is **not** needed. Uses `claude` (default) or `amp`.
