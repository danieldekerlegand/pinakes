# Artifact versioning — DVC removed, and how to bring it back

> **Status:** Archived · **Updated:** 2026-08-14 · **Owner:** pinakes

> **The `ml/…` rows below are historical.** That workspace was extracted into the private
> **`lugh`** repo (`docs/explanation/LUGH-EXTRACTION-PLAN.md`), taking its datasets/models with it — so
> the only large artifact this repo still owns is `build/corpus`, which is also the handoff
> lugh now pulls. Any versioning scheme adopted here has to publish it, not just store it.

**Status: Option C is implemented for `build/corpus`**, producer *and* consumer side — see
[The corpus handoff](#the-corpus-handoff-buildcorpus--consumers) below: a
[packaging command](#the-corpus-handoff-buildcorpus--consumers), a
[release workflow](#publishing-the-release-path) that uploads it as a private asset, and the
[authenticated pull](#pulling-what-a-consumer-runs) consumers perform. Everything else
in this repo is still an unversioned, git-ignored build output regenerated from committed
inputs; DVC was removed in the flatten's Phase 0 (see
[UNIFIED-PROJECT-PLAN.md](./UNIFIED-PROJECT-PLAN.md) §4/§9).

## The corpus handoff: `build/corpus` → consumers

`build/corpus` is the canonical node/edge TSV export and the one large artifact this repo
still owns. With DVC gone, a consumer that needs it (the private **`lugh`** trainer, via
its `LUGH_CORPUS_DIR`) does not check out a pointer — it downloads a **published,
checksummed tarball**. This is the producer side of that seam
([LUGH-EXTRACTION-PLAN.md](../explanation/LUGH-EXTRACTION-PLAN.md)).

```bash
# 1. Regenerate the corpus from the committed lexicons (writes the gitignored export).
npx tsx scripts/export-for-engine.ts

# 2. Package it. Writes dist/corpus-<version>.{tar.gz,tar.gz.sha256} + a release manifest.
uv run --all-packages pinakes_engine publish-corpus --out dist
# published corpus-daee9ced7d1b: 26 file(s), 1843570 byte(s) -> dist/corpus-daee9ced7d1b.tar.gz
#   sha256:   2d24325fde2b48f94f4eaae431af4bc80c99f1df21b7906d35a08eece5089f60
#   manifest: dist/corpus-daee9ced7d1b-manifest.json (sha256:…)
# (the version/digest above is the corpus as of 105 US-2 — 17 node + 8 edge types
#  + manifest.json; both move with the lexicons, the *reproducibility* does not)
```

| Written | What it is |
|---|---|
| `dist/corpus-<version>.tar.gz` | the bundle; every file laid out under `corpus-<version>/` |
| `dist/corpus-<version>.tar.gz.sha256` | `sha256sum` format, so a downloader runs `sha256sum -c` and nothing else |
| `dist/corpus-<version>-manifest.json` | node/edge counts, per-type breakdown, per-file SHA-256, bundle digest, and the **licence partition** (what may be redistributed under which terms) |

`dist/` is gitignored — it is a release stage, not a committed tree.

**The version is content-addressed by default:** 12 hex digits of a digest over the sorted
per-file paths and hashes. So the same corpus always publishes under the same name and the
same sha256, and a *different* name always means different bytes. Pass `--version 2026.08.1`
for a semantic release tag instead.

**Why content-addressing is honest here.** `scripts/export-for-engine.ts` mints csids
deterministically and propagates provenance verbatim, so re-exporting the same lexicons is
byte-identical; the archive itself pins mtimes/owner/mode and sorts file order
(`engine/src/pinakes_engine/orchestrate/package.py`). Re-running the whole two-step sequence
reproduces the version. This is **not** true of the engine's own `out/<job>/corpus` — its
acquisition adapter stamps `retrieved_at` with the ingestion wall-clock — so package *that*
with plain `pinakes_engine package`, which pins one point-in-time bundle
(`engine/docs/convergence-build.md`).

**No corpus, no-op.** With `build/corpus` absent the command prints
`nothing to publish: … export it first (npx tsx scripts/export-for-engine.ts)` and exits 0 —
the corpus is a regenerable build output, so its absence in a fresh checkout is not an error.
CI, where the export step ran immediately before, passes `--require-corpus` to turn absence
back into a failure.

**One path, no `--corpus` flag.** Both halves resolve the repo-root `build/corpus` by
default — `scripts/export-for-engine.ts`'s `EXPORT_DIR` writes it and `publish-corpus`'s
`CORPUS_REL` reads it — so the two-step sequence above needs no path argument (105
US-1/US-2 closed the old split, where the export landed under a tracked
`export/pinakes_engine`). `--corpus` still takes any directory holding `nodes/` + `edges/`.

> **Package only a freshly-exported corpus.** `build/corpus` is also the parent five other
> scripts hang their output off — `convergence-qa` (`convergence/`), `reconciliation-report`
> (`reconciliation/`), `export-entity-grounding` (`entity-grounding/`), `export-insimul-pack`
> (`insimul-grounding/`), `import-from-engine` (`writeback/`). The packager includes *every*
> top-level child of a bare corpus dataset, so a tarball taken after one of those runs
> carries their report dirs and will not reproduce CI's digest (CI runs the export and
> nothing else). Re-run step 1 into a clean tree before step 2.

### Publishing: the release path

[`.github/workflows/publish-corpus.yml`](../../.github/workflows/publish-corpus.yml) is the
producer end-to-end. It is **`workflow_dispatch`-only** — a corpus release is a decision,
not a side effect of a push — and runs the two steps above plus the release:

| Step | What |
|---|---|
| `npx tsx scripts/export-for-engine.ts` | regenerate the corpus from the committed lexicons |
| `pinakes_engine publish-corpus --require-corpus --json` | package + checksum; `--require-corpus` makes an absent corpus a failure (the export just ran), `--json` emits `{version, tag, archive, checksum, manifest, sha256, …}` for the release step to key on |
| `sha256sum -c` | verify the sidecar *here*, on the bytes we just wrote — the same command the consumer runs |
| `gh release create corpus-<version> …` | upload the three assets to a release tagged with the corpus version |

Two inputs: `version` (blank = content-addressed) and `dry_run` (package + verify, release
nothing). **Re-running is safe.** The tag is the content-addressed version, so republishing
an unchanged corpus lands on the same tag with byte-identical assets (the workflow detects
the existing release and re-uploads with `--clobber`); a *new* tag always means the corpus
really changed. The release is created with `--latest=false` — a data channel must not
displace the repo's newest software release.

**The assets are private because the repo is.** GitHub release assets inherit repository
visibility, so there is no public URL to leak and every pull must authenticate — which is
exactly the property the handoff needs, since the corpus carries share-alike and
non-commercial licensed records (the release manifest's `licenses` block says which).

### DOI minting: the citable-snapshot handoff

The deterministic package is the snapshot to cite: the DOI must be minted against
**that exact version and archive SHA-256**, not against a later rebuild. DOI minting
is a credentialed Zenodo/DataCite handoff and is intentionally separate from the
hermetic package step. No token or DOI is stored in this repository until the
provider has returned one.

1. Run the export and package steps above, then save the `version`, `archive`, and
   `sha256` from the `--json` output.
2. Before minting, inspect the selected release manifest. If it already contains a
   DOI for that version, reuse it; do not create another deposition.
3. Upload the exact `corpus-<version>.tar.gz` to the provider and mint/reserve a DOI
   for that artifact. Keep the provider's returned DOI as an operator-held value.
4. Record the returned DOI and verify the archive again in the release manifest:

   ```bash
   uv run --all-packages pinakes_engine record-doi \
     dist/corpus-<version>-manifest.json "$DOI" \
     --archive dist/corpus-<version>.tar.gz
   ```

   The command derives and records the version and archive `sha256`, and refuses a
   filename/version mismatch, a digest mismatch, or an attempt to replace an
   existing DOI. The manifest is the citation record; the manifest embedded inside
   the tarball is intentionally unchanged because changing it would change the
   archive SHA-256.
5. Upload the updated `corpus-<version>-manifest.json` alongside the tarball and
   checksum on the versioned release. The DOI is now tied to the bytes consumers
   verify with `sha256sum -c`.

`record-doi` is idempotent: repeating it with the same DOI, version, and archive
returns success without rewriting the manifest. A different DOI for the same
version fails closed. The mint step itself must therefore check the manifest before
calling Zenodo/DataCite; CI can test the package and recording steps without live
credentials or network access.

### Annual cadence: the scheduled release path

[`.github/workflows/annual-doi-release.yml`](../../.github/workflows/annual-doi-release.yml)
runs at 06:17 UTC every January 1 (and can be started manually for a dry run). It
regenerates `build/corpus` from the committed lexicons, runs the same
`publish-corpus --require-corpus --json` packaging path, verifies the `.sha256`
sidecar, and records the DOI with `record-doi --archive`. The generated manifest
therefore pins the content-addressed version, DOI, and SHA-256 of the exact tarball
that is published.

The workflow uses the `ZENODO_TOKEN` repository secret and optional
`ZENODO_BASE_URL` repository variable; the Zenodo deposition request is the only
credentialed/egress-requiring step. Production uses Zenodo, while a sandbox URL can
be selected for an operator-run validation. The token is never committed or printed.

The corpus version is the idempotency key. Before reserving a DOI, the job downloads
the manifest from the existing `corpus-<version>` release. If that manifest already
has a DOI, the job reuses it and skips Zenodo, then safely re-uploads the same
content-addressed assets. Thus a retry or an unchanged annual run cannot mint a
second DOI; a new corpus version gets a new release manifest and a new DOI. A
manual dry run packages and verifies only, without credentials or publication.

The API's living-dataset state keeps the release history separately from these
versioned assets. `GET /api/living-dataset/status` presents the last recorded entry
as `currentRelease` and includes every prior entry in `releaseHistory`; each DOI is
enriched with the human and BibTeX citations on both surfaces. Deployments should
record the newly minted release through the living-dataset release path so the
landing surface advances alongside the published asset.

### Pulling: what a consumer runs

The consumer is the private [`lugh`](../explanation/LUGH-EXTRACTION-PLAN.md) trainer, whose
`LUGH_CORPUS_DIR` points at an extracted bundle (without it, its live-corpus tests skip and
CI stays green fixture-only). The pull is authenticated `gh`, then verify, then extract:

```bash
gh auth status                                  # a token with read access to the private repo
gh release download corpus-<version> \
  --repo <owner>/pinakes --pattern 'corpus-*'   # tarball + .sha256 + manifest

sha256sum -c corpus-<version>.tar.gz.sha256     # MUST pass before extracting
tar -xzf corpus-<version>.tar.gz                # -> corpus-<version>/{nodes,edges}/…

export LUGH_CORPUS_DIR="$PWD/corpus-<version>"
```

- **Verify before extracting, always.** The sidecar is plain `sha256sum` format over a bare
  filename, so `sha256sum -c` works from whatever directory the asset landed in — no
  arguments, no jq, no trust in the transport. On macOS, `shasum -a 256 -c` reads the same
  file.
- **`gh release download` needs the token, not a URL.** A private asset's browser URL is not
  fetchable with a bare `curl`; use `gh` (or `curl -H "Authorization: Bearer $GH_TOKEN" -L`
  against the *API* asset URL with `Accept: application/octet-stream`). In lugh's CI that
  token is a repo secret with read access to this repo — `GITHUB_TOKEN` is scoped to the
  repo it runs in and cannot read this one.
- **Omitting `--pattern` also downloads the release manifest** — `corpus-<version>-manifest.json`
  carries the node/edge counts, per-file SHA-256s and the licence partition. Pull it when the
  consumer needs to record *what* it trained on, or to check a per-file hash after extraction.
  (The same JSON also ships **inside** the tarball as `release-manifest.json`.)
- **Pin the version, don't chase the newest.** Record `corpus-<version>` + the sha256 next to
  any metric measured on it; the content-addressed tag is what makes that reference resolvable
  later. `gh release list` shows what exists.

## What was removed

| Removed | Was |
|---------|-----|
| `.dvc/`, `.dvcignore` | repo-root DVC init + a `localremote` pointing at `dvc-storage/` |
| `build/corpus.dvc` | pointer for the canonical node/edge TSV export |
| `engine/out/pinakes-full.dvc` | pointer for the full Datalog/Neo4j rebuild output |
| `ml/data.dvc`, `ml/models.dvc` | pointers for ML datasets/embeddings and the slm-pilot GGUF bundle |
| `dvc>=3.0` in `ml/pyproject.toml` | 54 transitive packages in `ml/uv.lock` |

## Why

- The `dvc-storage/` local-directory remote was **stranded** — the pointers named
  content hashes whose bytes no longer existed anywhere, so `dvc pull` could not
  restore any of them. The pins were decorative.
- Every tracked tree is **regenerable** from committed inputs (category specs,
  export CLIs, `configs/*.json`, seeds) — the exporters are deterministic and
  byte-stable by design, which is what made DVC attractive but also makes it
  optional.
- The slm-pilot GGUF (`ml/models`, 1.9 GB) was never finetuned in production, so
  the one genuinely un-regenerable artifact never existed.
- A local-only remote gives no collaborator or CI benefit — the cost (a 54-package
  dependency tree, four pointer files that drift, a re-pin step after every
  regeneration) bought nothing.

The output paths stay git-ignored as regenerable build outputs:
`build/corpus`, `engine/out/`, `ml/data`, `ml/artifacts`, `ml/models`.

## Historical hashes

Metrics recorded against a specific corpus version still cite the DVC md5 that
pinned it (e.g. `docs/explanation/ml-baselines.md` cites the canonical export as
`e418c976755c57876e0be1438c6295b7.dir`). Those strings are now **provenance
labels, not resolvable references** — nothing can fetch that tree. Treat them as
"which build this number came from", and re-measure rather than trying to restore.

## Re-enabling later

Bring versioning back if — and only if — one of these becomes true: CI needs to
fetch a build output, a collaborator needs the exact bytes, or a published metric
must be reproducible from a pinned dataset.

### Option A — DVC with a *cloud* remote

The mistake to avoid repeating is the local-directory remote. Point it at
real storage from the start:

```bash
uv add --project ml 'dvc[s3]>=3.0'          # or dvc[gs], dvc[azure]
uv run --project ml dvc init                # recreates .dvc/ + .dvcignore at the repo root
uv run --project ml dvc remote add -d origin s3://<bucket>/pinakes
uv run --project ml dvc add build/corpus ml/data
git add build/corpus.dvc ml/data.dvc .dvc .dvcignore
uv run --project ml dvc push
```

Then drop the corresponding `.gitignore` entries for whatever DVC starts managing
(DVC writes its own ignore rules next to each tracked path).

### Option B — git-lfs

Simpler if the only need is "a few large binaries travel with the repo", with no
pipeline/experiment features:

```bash
git lfs install
git lfs track "ml/models/**/*.gguf"
git add .gitattributes
```

LFS stores bytes on the git remote, so there is no separate storage to configure —
but it has no notion of "this metric was measured on that dataset version", which
is the property DVC pointers provided.

### Option C — published release artifacts

The lowest-friction option, and the one **taken** for `build/corpus`: publish a versioned
tarball of a corpus build as a (private) release asset and record its sha256 next to any
metric measured on it. No tooling, no daemon, no dependency tree. Implemented in
[The corpus handoff](#the-corpus-handoff-buildcorpus--consumers) above —
`pinakes_engine publish-corpus` + `.github/workflows/publish-corpus.yml` +
`gh release download`; the other trees listed here are still unversioned.
