/**
 * The `.env` purge, enforced instead of merely recorded — `docs/explanation/SECURITY.md`
 * § "Git history rewrite — the `.env` purge".
 *
 * WHAT A HISTORY REWRITE ACTUALLY LEAVES BEHIND, AND WHY THAT NEEDS A TEST. On
 * 2026-08-25 `git filter-repo --path .env --invert-paths` removed the four commits
 * that carried a third party's Gemini key, and the rewrite was force-pushed. A
 * rewrite is a one-time event; the property it establishes — no ref in this
 * repository leads to a `.env` — is a standing invariant that any later commit can
 * break, and a `.gitignore` line is a convention until something fails on it. So
 * this guard re-derives the invariant from git on every run rather than trusting
 * the record of the day it was true.
 *
 * IT VERIFIES REF BY REF, NOT BRANCH BY BRANCH, BECAUSE THAT IS WHERE THE PURGE
 * NEARLY FAILED. `refs/tags/corpus-42989db982ad` pointed into orphaned pre-rewrite
 * history that `filter-repo` had rewritten but nobody force-pushed, so the key
 * stayed reachable from a fully "clean" `main`. `git log --all` covers tags,
 * remote-tracking refs and notes; `git log main` would have reported success with
 * the key still served.
 *
 * SEPARATE FROM `compromised-credentials.test.ts` ON PURPOSE. That guard asks "has
 * a burned credential come back into the WORKING TREE?" — a content question about
 * one snapshot. This one asks "can any ref still reach the file that carried it?"
 * — a reachability question about history. A tree can be spotless while a tag
 * still serves the leak, which is precisely what happened here.
 *
 * WHAT IT CANNOT PROVE, AND DOES NOT PRETEND TO. Clones and forks taken before the
 * rewrite still hold the blob, and unreferenced objects remain retrievable by SHA
 * — on GitHub for a period, and in this very checkout until it is garbage-
 * collected. Nothing runnable here reaches those copies. The tests at the bottom
 * therefore guard the RECORD of what the purge does not achieve, because the
 * pressure on such a record is always to read as finished.
 *
 * NO KEY LITERALS IN THIS FILE. It names `.env` and variable names only; the value
 * is not recoverable from this repository and must not be reintroduced to test it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** The single path the rewrite removed. Scope was exactly this, deliberately. */
const PURGED_PATH = ".env";

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

function readRepoFile(rel: string): string {
  return readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

/** Non-empty lines, the shape nearly every `git` plumbing call returns. */
function lines(out: string): string[] {
  return out.split("\n").filter((l) => l.length > 0);
}

// ───────────────────── the invariant the rewrite established ─────────────────────

describe("no ref in this repository can reach a committed .env", () => {
  it("has real history to sweep — a shallow clone would be a silent pass", () => {
    // The whole check is `git log --all`. On a depth-1 checkout that sweeps one
    // commit and passes trivially, which is the "coverage that isn't" failure
    // SECURITY.md names. Red here means: fetch the history, then re-run.
    expect(git("rev-parse", "--is-shallow-repository")).toBe("false");
    expect(Number(git("rev-list", "--all", "--count"))).toBeGreaterThan(1000);
  });

  it("sweeps tags and remote-tracking refs too, not just branches", () => {
    // The corpus tag is what made this necessary; assert the sweep's reach
    // rather than assuming `--all` means what it says.
    const refs = lines(git("for-each-ref", "--format=%(refname)"));
    expect(refs.some((r) => r.startsWith("refs/tags/"))).toBe(true);
    expect(refs).toContain("refs/heads/main");
  });

  it(`finds 0 commits touching ${PURGED_PATH} across every ref`, () => {
    const offenders = lines(
      git("log", "--all", "--format=%H %s", "--", PURGED_PATH),
    );
    expect(offenders).toEqual([]);
  });

  it("finds 0 commits touching it on the pushed main specifically", () => {
    const offenders = lines(git("log", "main", "--format=%H %s", "--", PURGED_PATH));
    expect(offenders).toEqual([]);
  });

  it(`has no tracked ${PURGED_PATH} in the tree`, () => {
    expect(lines(git("ls-files", "--", PURGED_PATH))).toEqual([]);
  });

  it("proves the sweep can fail — a path that IS in history is found", () => {
    // Negative control. Without it, all four assertions above are equally
    // satisfied by a `git log` invocation that silently matches nothing.
    const found = lines(git("log", "--all", "--format=%H", "--", ".env.example"));
    expect(found.length).toBeGreaterThan(0);
  });
});

// ─────────────────── what stops the next one landing in history ───────────────────

describe("a secret file cannot be re-committed", () => {
  it("`.gitignore` ignores .env and its local variants", () => {
    for (const candidate of [".env", ".env.local", ".env.production.local"]) {
      // `check-ignore` exits 1 when the path is NOT ignored, so a throw is the
      // failure — assert on the matching rule, not merely on the exit code.
      const rule = git("check-ignore", "-v", "--no-index", candidate);
      expect(rule).toContain(".gitignore");
    }
  });

  it("`.env.example` survives as the template, with empty key placeholders", () => {
    expect(lines(git("ls-files", "--", ".env.example"))).toEqual([".env.example"]);
    const template = readRepoFile(".env.example");
    for (const variable of ["GEMINI_API_KEY", "GOOGLE_TRANSLATE_API_KEY"]) {
      expect(template).toMatch(new RegExp(`^${variable}=\\s*$`, "m"));
    }
  });

  it("the secret-scan workflow is in place and actually runs the scan", () => {
    const workflow = ".github/workflows/secret-scan.yml";
    expect(existsSync(path.join(REPO_ROOT, workflow))).toBe(true);
    const yaml = readRepoFile(workflow);
    expect(yaml).toContain("secret-scan");
    expect(yaml).toMatch(/run:\s*npm run secret-scan/);
    // On every push, not only on PRs into main — a leak lands on the branch.
    expect(yaml).toMatch(/push:/);
  });
});

// ───────────────── the record, and the part it must never stop saying ─────────────────

/**
 * A purge record's failure mode is reading as finished. These four are what stay
 * true no matter how clean `git log --all` gets, so they are held red rather than
 * left to convention.
 */
const NOT_ACHIEVED: readonly { label: string; pattern: RegExp }[] = [
  { label: "clones and forks retain the blob", pattern: /clones and forks/i },
  {
    label: "unreferenced objects survive by SHA",
    pattern: /[Uu]nreferenced objects survive by SHA/,
  },
  { label: "the key may still be live", pattern: /key may still be live/i },
  {
    label: "the rewrite does not stop the next leak",
    pattern: /does not stop the next one/i,
  },
];

/**
 * The record lives in ONE section, and the assertions below are scoped to it.
 * Matching against the whole document would let a phrase elsewhere in SECURITY.md
 * satisfy a claim this section had quietly dropped — the first draft of this guard
 * did exactly that, and passed a control it should have failed.
 */
function purgeSection(doc: string): string {
  const start = doc.indexOf("## Git history rewrite");
  if (start === -1) return "";
  const end = doc.indexOf("\n## ", start + 1);
  return end === -1 ? doc.slice(start) : doc.slice(start, end);
}

describe("SECURITY.md records the rewrite, and what it does not achieve", () => {
  const doc = purgeSection(readRepoFile("docs/explanation/SECURITY.md"));

  it("the section exists to be read — an empty slice would pass everything below", () => {
    expect(doc.length).toBeGreaterThan(1000);
  });

  it("carries the rewrite record, dated, with the command that ran", () => {
    expect(doc).toContain("## Git history rewrite");
    expect(doc).toContain("git filter-repo --path .env --invert-paths");
    expect(doc).toMatch(/\*\*2026-08-25\*\*/);
  });

  it("records that scope was exactly .env, and why it was not widened", () => {
    expect(doc).toMatch(/Scope is exactly `\.env`/);
  });

  it("records that the rewrite was reversible until the force-push", () => {
    // The bundle is held out-of-band on purpose: it is the one artefact that
    // still contains the key, so committing it would undo the purge.
    expect(doc).toMatch(/bundle .*before.* the rewrite|bundle of all refs was taken/i);
    expect(doc).toMatch(/out-of-band/i);
  });

  it("records the tag that had to be re-pointed — the near-miss, not just the win", () => {
    expect(doc).toContain("refs/tags/corpus-42989db982ad");
    expect(doc).toContain("f462f6cb");
  });

  for (const { label, pattern } of NOT_ACHIEVED) {
    it(`still says what the purge does NOT achieve: ${label}`, () => {
      expect(doc).toMatch(pattern);
    });
  }
});
