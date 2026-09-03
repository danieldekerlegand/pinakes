/**
 * The standing rule from `docs/explanation/SECURITY.md` § "Permanently compromised
 * credentials", enforced instead of merely written.
 *
 * WHY THIS EXISTS SEPARATELY FROM `secret-scan.ts`. The secret scanner answers
 * "does this tree contain something key-shaped?" and is deliberately escapable —
 * an inline `secret-scan:allow` marker or a path in its allowlist switches it off
 * for a line or a file, because a scanner nobody can silence is a scanner everyone
 * bypasses with `--no-verify`. That trade-off is right for a generic scanner and
 * wrong for a credential we KNOW is burned. This guard answers a narrower question
 * — "has a credential on the permanently-compromised register come back?" — and
 * has no allowlist and no inline escape hatch at all. It also runs in `vitest`,
 * which `.chief/verify.sh` selects on any TypeScript change, so it is a merge gate
 * and not only a CI/pre-commit one.
 *
 * WHAT "PERMANENTLY COMPROMISED" MEANS HERE. The exposed Gemini key belongs to a
 * third party. This repository cannot revoke it, cannot compel an answer about
 * whether it was revoked, and must not assume it was. So it is treated as live
 * forever: never reused, never re-pointed, and any replacement issued on an
 * account this project owns. A key handled that way needs no confirmation from
 * anyone to be handled safely.
 *
 * TWO RULES, DELIBERATELY DIFFERENT IN STRENGTH.
 *   1. SHAPE — no token of a registered credential's issued shape may appear
 *      anywhere in the tracked tree. This is the rule that actually bites, and it
 *      is broader than the register on purpose: it also catches a REPLACEMENT key
 *      committed in the compromised one's place, which is the realistic way the
 *      posture decays.
 *   2. IDENTITY — when the register carries a SHA-256 fingerprint, a shape hit
 *      whose digest matches is named as that specific credential. A SHA-256 of a
 *      ~208-bit key is not reversible, so the fingerprint is not itself a secret
 *      and is safe to commit; it is what turns "some Google key" into "the key we
 *      know is burned".
 *
 * THE GEMINI FINGERPRINT IS NULL, AND THAT IS THE PURGE WORKING. The raw value is
 * not recoverable from this repository: `git filter-repo` removed the four
 * `.env`-bearing commits on 2026-08-25, `git log --all -S` finds it in zero
 * commits, no `.env` exists in the tree, and the pre-rewrite bundle is held
 * out-of-band. Rule 1 covers the credential regardless of the fingerprint — the
 * test below proves that on the real register entry, not just a synthetic one.
 * An operator holding the value can fill the fingerprint in; SECURITY.md carries
 * the one-line command.
 *
 * NO LITERAL KEYS IN THIS FILE. Shapes and fixtures are assembled from fragments
 * at runtime, following `secret-scan.test.ts` and `no-client-side-keys.test.ts`,
 * so this file never becomes the thing it guards. The tree sweep below includes
 * this file, so that claim is enforced rather than asserted.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** One credential on the permanently-compromised register. */
export interface CompromisedCredential {
  /** Stable id, cited by `docs/explanation/SECURITY.md`. */
  id: string;
  provider: string;
  /** Env var the credential was issued for — the name, never the value. */
  variable: string;
  /**
   * Source of a regex matching every token of this credential's ISSUED SHAPE.
   * Assembled from fragments at load time so no register entry spells out a
   * scannable prefix.
   */
  shapeSource: string;
  /** Lower-case hex SHA-256 of the exact value, or `null` when unrecoverable. */
  sha256: string | null;
  status: "PERMANENTLY_COMPROMISED";
  /** When the exposure was found / the tree was cleaned. */
  exposedRecord: string;
  /** Why it is on the register, in one line. */
  why: string;
}

/** `AIza` + 35 chars — Google's issued API-key shape. Never written whole. */
const GOOGLE_API_KEY_SHAPE = "\\b" + "AI" + "za" + "[0-9A-Za-z_-]{35}\\b";

/**
 * The register. Entries are ADDED, never removed: a credential does not stop
 * being compromised because time passed, and a confirmed revocation we do not
 * control is not something this repository can verify.
 */
export const COMPROMISED_CREDENTIALS: readonly CompromisedCredential[] = [
  {
    id: "gemini-api-key-2026-08",
    provider: "Google Gemini / generativelanguage",
    variable: "GEMINI_API_KEY",
    shapeSource: GOOGLE_API_KEY_SHAPE,
    sha256: null,
    status: "PERMANENTLY_COMPROMISED",
    exposedRecord:
      "committed in four `.env` commits and inlined into the client bundle via " +
      "`VITE_`-prefixed use; prefix removed and history purged 2026-08-25 " +
      "(tasks/chief/103-rotate-keys-purge-env-history.json)",
    why:
      "owned by a third party; this repository cannot revoke it and has received " +
      "no confirmation that anyone else did, so it is assumed live forever",
  },
];

/** A file handed to the pure core. */
export interface SourceFile {
  path: string;
  content: string;
}

/** One occurrence of a registered credential's shape. */
export interface CredentialHit {
  path: string;
  /** 1-based line number. */
  line: number;
  credentialId: string;
  /** True when the token's SHA-256 matches the register's fingerprint. */
  identified: boolean;
  /** The offending token, masked so a finding never re-leaks the secret. */
  match: string;
}

/** Lower-case hex SHA-256 — the fingerprint format the register stores. */
export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Mask a token so the report itself is safe to paste into a ticket. */
export function maskToken(token: string): string {
  if (token.length <= 8) return "****";
  return `${token.slice(0, 4)}…${token.slice(-2)}`;
}

/**
 * The pure core: every registered-shape token in one file. Filesystem- and
 * network-free, so the rule is testable without touching the tree.
 */
export function findCompromisedCredentials(
  file: SourceFile,
  register: readonly CompromisedCredential[] = COMPROMISED_CREDENTIALS,
): CredentialHit[] {
  const hits: CredentialHit[] = [];
  const lines = file.content.split(/\r?\n/);
  for (const credential of register) {
    const re = new RegExp(credential.shapeSource, "g");
    for (let i = 0; i < lines.length; i++) {
      for (const m of lines[i].matchAll(re)) {
        hits.push({
          path: file.path,
          line: i + 1,
          credentialId: credential.id,
          identified:
            credential.sha256 !== null && sha256(m[0]) === credential.sha256,
          match: maskToken(m[0]),
        });
      }
    }
  }
  return hits;
}

// ───────────────────────────── the rule itself ─────────────────────────────

/** A synthetic burned credential, so the mechanism is proven end to end. */
const FIXTURE_VALUE = "AI" + "za" + "Sy" + "Q3".repeat(16) + "k";
const FIXTURE_REGISTER: CompromisedCredential[] = [
  {
    id: "fixture-credential",
    provider: "fixture",
    variable: "FIXTURE_API_KEY",
    shapeSource: GOOGLE_API_KEY_SHAPE,
    sha256: sha256(FIXTURE_VALUE),
    status: "PERMANENTLY_COMPROMISED",
    exposedRecord: "never real — a test fixture",
    why: "proves the register mechanism without depending on a real value",
  },
];

describe("the rule itself", () => {
  it("the fixture value really is key-shaped, or the rest proves nothing", () => {
    expect(FIXTURE_VALUE).toMatch(new RegExp(GOOGLE_API_KEY_SHAPE));
  });

  it("names the specific credential when the fingerprint matches", () => {
    const hits = findCompromisedCredentials(
      { path: "web/src/lib/model.ts", content: `const k = "${FIXTURE_VALUE}";` },
      FIXTURE_REGISTER,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      path: "web/src/lib/model.ts",
      line: 1,
      credentialId: "fixture-credential",
      identified: true,
    });
  });

  it("still flags a DIFFERENT key of the same shape — a replacement is not a fix", () => {
    const replacement = "AI" + "za" + "Sy" + "Zw".repeat(16) + "p";
    const hits = findCompromisedCredentials(
      { path: "web/src/lib/model.ts", content: `const k = "${replacement}";` },
      FIXTURE_REGISTER,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].identified).toBe(false);
  });

  it("flags a shape hit for a register entry with NO fingerprint — the null case is covered", () => {
    const noFingerprint = FIXTURE_REGISTER.map((c) => ({ ...c, sha256: null }));
    const hits = findCompromisedCredentials(
      { path: ".env", content: `FIXTURE_API_KEY=${FIXTURE_VALUE}` },
      noFingerprint,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].identified).toBe(false);
  });

  it("passes clean source", () => {
    const ok = `const k = process.env.GEMINI_API_KEY;\nconst r = fetch("/api/generate");`;
    expect(
      findCompromisedCredentials({ path: "server.ts", content: ok }, FIXTURE_REGISTER),
    ).toEqual([]);
  });

  it("never re-leaks the value it found", () => {
    const hits = findCompromisedCredentials(
      { path: "a.ts", content: FIXTURE_VALUE },
      FIXTURE_REGISTER,
    );
    expect(hits[0].match).not.toContain(FIXTURE_VALUE);
    expect(FIXTURE_VALUE).not.toContain(hits[0].match);
    expect(hits[0].match).toBe(maskToken(FIXTURE_VALUE));
  });
});

// ─────────────────────────────── the register ───────────────────────────────

describe("the register", () => {
  it("carries the exposed Gemini key, permanently", () => {
    const gemini = COMPROMISED_CREDENTIALS.find(
      (c) => c.id === "gemini-api-key-2026-08",
    );
    expect(gemini).toBeDefined();
    expect(gemini!.status).toBe("PERMANENTLY_COMPROMISED");
    expect(gemini!.variable).toBe("GEMINI_API_KEY");
  });

  it("covers every entry by shape, so a null fingerprint is not a hole", () => {
    for (const credential of COMPROMISED_CREDENTIALS) {
      const planted = "AI" + "za" + "Sy" + "7f".repeat(16) + "x";
      const hits = findCompromisedCredentials(
        { path: "planted.ts", content: planted },
        [credential],
      );
      expect(hits.map((h) => h.credentialId)).toEqual([credential.id]);
    }
  });

  it("stores a fingerprint, if it stores one at all, as lower-case hex SHA-256", () => {
    for (const credential of COMPROMISED_CREDENTIALS) {
      if (credential.sha256 === null) continue;
      expect(credential.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("is documented as a standing rule in SECURITY.md, by id", () => {
    const doc = readFileSync(
      path.join(REPO_ROOT, "docs", "explanation", "SECURITY.md"),
      "utf8",
    );
    expect(doc).toContain("PERMANENTLY COMPROMISED");
    for (const credential of COMPROMISED_CREDENTIALS) {
      expect(doc).toContain(credential.id);
    }
  });
});

// ───────────────────────────── the tracked tree ─────────────────────────────

/** Extensions that are never source and noisy to read as text. */
const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "pdf", "woff", "woff2", "ttf",
  "eot", "otf", "mp4", "mov", "webm", "zip", "gz", "tgz", "wasm", "duckdb",
  "db", "sqlite", "parquet",
]);

/**
 * Every tracked path worth reading. NO path allowlist and no inline escape
 * hatch — unlike `secret-scan.ts`, which has both by design. A burned credential
 * has no legitimate home in this tree, including in the file that guards it.
 */
function trackedTextFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "-z"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split("\0").filter((p) => {
    if (!p) return false;
    const base = p.split("/").pop()!;
    const ext = base.includes(".") ? base.split(".").pop()!.toLowerCase() : "";
    return !BINARY_EXTENSIONS.has(ext);
  });
}

describe("no registered credential appears anywhere in the tracked tree", () => {
  const files = trackedTextFiles();

  it("finds files to check — an empty sweep would be a silent pass", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("includes this guard, so 'no literal keys in this file' is enforced", () => {
    expect(files).toContain("scripts/compromised-credentials.test.ts");
  });

  it("finds no occurrence of a registered credential's shape", () => {
    // Cheap literal pre-filter before the regex: the sweep reads the whole
    // tracked tree (~53 MB, corpus TSVs included) and substring search is an
    // order of magnitude cheaper than a global regex over all of it.
    const PREFIX = "AI" + "za";
    const offenders: string[] = [];
    for (const rel of files) {
      let content: string;
      try {
        content = readFileSync(path.join(REPO_ROOT, rel), "utf8");
      } catch {
        continue; // unreadable / binary-in-disguise — nothing to scan
      }
      if (!content.includes(PREFIX)) continue;
      for (const hit of findCompromisedCredentials({ path: rel, content })) {
        offenders.push(
          `${hit.path}:${hit.line} [${hit.credentialId}]` +
            `${hit.identified ? " IDENTIFIED" : " same-shape"} match=${hit.match}`,
        );
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ───────────────────── the record, and what it must keep saying ─────────────────────

/**
 * The rule above closes THIS PROJECT'S obligation — depend on the key nowhere,
 * guard its return, record the attempt. It does not close the exposure, and the
 * pressure on a record like this is always to read as finished. These tests hold
 * the three things that stay true no matter how clean the tree gets: the key may
 * still be live, clones and forks keep the purged blob, and GitHub may serve
 * unreferenced objects by SHA for a period. Dropping one to look done is the
 * failure mode, so it is a red test rather than a convention.
 */
const NOT_ACHIEVED: readonly { label: string; pattern: RegExp }[] = [
  { label: "the key may still be live", pattern: /still be live/i },
  { label: "clones and forks retain the blob", pattern: /clones and forks/i },
  {
    label: "GitHub may serve unreferenced objects by SHA",
    pattern: /unreferenced objects by SHA/i,
  },
];

/**
 * Chief moves a tasklist into `completed/` when it retires it, so pinning either
 * location alone makes this test go red on a bookkeeping move rather than on a
 * change to the tasklist. Resolve both, and fail loudly if it is gone entirely.
 */
const TASKLIST_103 = [
  "tasks/chief/completed/103-rotate-keys-purge-env-history.json",
  "tasks/chief/103-rotate-keys-purge-env-history.json",
].find((rel) => existsSync(path.join(REPO_ROOT, rel)))!;

function readRepoFile(rel: string): string {
  return readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

/** The public notice the outreach record cites — it must exist to be cited. */
const PUBLISHED_NOTICE = ".github/SECURITY.md";

/**
 * The published notice is a BROADCAST. The record must keep saying so, or the
 * dated row quietly reads as "we told them" — which nobody could show happened.
 */
function recordsBroadcastNotDirect(doc: string): boolean {
  return /Broadcast, not a direct notice/i.test(doc);
}

describe("the outreach is a record, not a dependency", () => {
  const doc = readRepoFile("docs/explanation/SECURITY.md");

  it("SECURITY.md carries a dated outreach record", () => {
    expect(doc).toContain("### Outreach record");
    // The attempt is datable; the reply is not ours to schedule.
    expect(doc).toMatch(/No confirmation received as of \d{4}-\d{2}-\d{2}/);
  });

  it("records a DATED attempt this project actually made", () => {
    // Publication is the one outreach channel this project controls, so it is
    // the one attempt it can date and evidence. The row must carry a real date,
    // not a placeholder.
    const rows = doc
      .split("\n")
      .filter((l) => /^\| \d{4}-\d{2}-\d{2} \|/.test(l) && /notice/i.test(l));
    expect(rows.length).toBeGreaterThan(0);
  });

  it("cites a published notice that EXISTS — the failure this doc names twice", () => {
    // "A documented guard that is absent is worse than an undocumented gap,
    // because a reader stops looking." The same applies to a cited notice: an
    // outreach nobody can open reads as coverage and is not.
    expect(doc).toContain(PUBLISHED_NOTICE);
    const notice = readRepoFile(PUBLISHED_NOTICE);
    for (const credential of COMPROMISED_CREDENTIALS) {
      expect(notice).toContain(credential.id);
    }
    // It is a notice, not a claim of revocation.
    expect(notice).toMatch(/does not claim the key was revoked/i);
  });

  it("keeps the un-made DIRECT attempt as an empty row rather than dropping it", () => {
    // An outreach nobody can evidence must not be written as though it happened:
    // publishing a broadcast is not the same as notifying the owning account.
    expect(doc).toMatch(/Direct out-of-band notice to the owning account — NOT SENT/);
    expect(recordsBroadcastNotDirect(doc)).toBe(true);
  });

  for (const { label, pattern } of NOT_ACHIEVED) {
    it(`SECURITY.md still says what is NOT achieved: ${label}`, () => {
      expect(doc).toMatch(pattern);
    });
  }
});

describe(`${TASKLIST_103} can be satisfied by this project`, () => {
  interface Tasklist {
    description: string;
    userStories: { id: string; acceptanceCriteria: string[] }[];
  }
  const tasklist = JSON.parse(readRepoFile(TASKLIST_103)) as Tasklist;
  const criteria = tasklist.userStories.flatMap((s) => s.acceptanceCriteria);

  it("no criterion waits on a third party confirming a revocation", () => {
    const waiting = criteria.filter((c) =>
      /^Confirm out-of-band/i.test(c.trim()),
    );
    expect(waiting).toEqual([]);
  });

  it("asks instead for the register, the guard and the recorded attempt", () => {
    const rewritten = criteria.filter((c) =>
      c.includes("gemini-api-key-2026-08"),
    );
    expect(rewritten).toHaveLength(1);
    expect(rewritten[0]).toContain("Outreach record");
    expect(rewritten[0]).toMatch(/NOT required/);
  });

  for (const { label, pattern } of NOT_ACHIEVED) {
    it(`still records what is NOT achieved: ${label}`, () => {
      expect(tasklist.description).toMatch(pattern);
    });
  }
});
