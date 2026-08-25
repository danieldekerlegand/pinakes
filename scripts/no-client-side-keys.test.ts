/**
 * The regression guard `docs/explanation/SECURITY.md` has described since US-002 —
 * which, until 2026-08-25, did not exist. The doc cited it as
 * `server/security/translate-proxy.test.ts`; there is no `server/security/`
 * directory in this repository and no test anywhere asserted on `VITE_` prefixes.
 * A documented guard that is absent is worse than an undocumented gap, because a
 * reader stops looking.
 *
 * WHAT THIS PROTECTS. Vite inlines any `VITE_`-prefixed variable into the client
 * bundle at build time. A provider key under that prefix is therefore published to
 * every browser that loads the app, independently of git history. This repository
 * shipped exactly that: `VITE_GEMINI_API_KEY` carried the same value as the
 * server-side `GEMINI_API_KEY`, so the key was reachable from the bundle as well as
 * from the four `.env` commits purged on 2026-08-25.
 *
 * The prefix was removed and the key rotated out. Nothing stopped it returning —
 * and the reason it would return is mundane: a browser feature needs the model, the
 * quickest way to reach it is a `VITE_` var, and the review that would catch it is a
 * human reading a diff. That is what this file is for.
 *
 * SCOPE. Broader than the doc's claim in one deliberate way: the doc guarded only
 * translate, while warning "never reintroduce a `VITE_`-prefixed Gemini var" with no
 * guard behind it. Gemini is the one that actually leaked, so both are covered here.
 *
 * NO LITERAL KEYS IN THIS FILE. Patterns are assembled from fragments at runtime,
 * following `scripts/secret-scan.test.ts`, so this file never becomes the thing it
 * is guarding against.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

/** Provider vars that must never carry a `VITE_` prefix. */
const FORBIDDEN_CLIENT_VARS = [
  "VITE_" + "GEMINI_API_KEY",
  "VITE_" + "GOOGLE_TRANSLATE_API_KEY",
  "VITE_" + "MERRIAM_WEBSTER_API_KEY",
];

/** Upstream endpoints the browser must never call directly. */
const FORBIDDEN_ENDPOINTS = [
  "generativelanguage" + ".googleapis.com",
  "translation" + ".googleapis.com",
];

/**
 * The pure core, so the rule itself is testable without touching the tree — the
 * same shape `secret-scan.test.ts` uses. Returns the offending needles found.
 */
export function findClientKeyLeaks(
  source: string,
  needles: readonly string[],
): string[] {
  return needles.filter((n) => source.includes(n));
}

/** Every source file under a directory, recursively, skipping build output. */
function sourceFiles(dir: string): string[] {
  const SKIP = new Set(["node_modules", "dist", "build", ".vite", "coverage"]);
  const out: string[] = [];
  const walk = (d: string) => {
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const e of entries) {
      if (SKIP.has(e)) continue;
      const p = path.join(d, e);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|jsx|mjs|cjs|html)$/.test(e)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

describe("the rule itself", () => {
  it("flags a forbidden var when present", () => {
    const bad = `const k = import.meta.env.${FORBIDDEN_CLIENT_VARS[0]};`;
    expect(findClientKeyLeaks(bad, FORBIDDEN_CLIENT_VARS)).toEqual([
      FORBIDDEN_CLIENT_VARS[0],
    ]);
  });

  it("flags a direct upstream endpoint", () => {
    const bad = `fetch("https://${FORBIDDEN_ENDPOINTS[0]}/v1beta/models");`;
    expect(findClientKeyLeaks(bad, FORBIDDEN_ENDPOINTS)).toEqual([
      FORBIDDEN_ENDPOINTS[0],
    ]);
  });

  it("passes clean source", () => {
    const ok = `const r = await fetch("/api/generate", { method: "POST" });`;
    expect(findClientKeyLeaks(ok, FORBIDDEN_CLIENT_VARS)).toEqual([]);
    expect(findClientKeyLeaks(ok, FORBIDDEN_ENDPOINTS)).toEqual([]);
  });
});

describe(".env.example declares no client-side provider key", () => {
  it("has no VITE_-prefixed provider var", () => {
    const envExample = readFileSync(
      path.join(REPO_ROOT, ".env.example"),
      "utf8",
    );
    expect(findClientKeyLeaks(envExample, FORBIDDEN_CLIENT_VARS)).toEqual([]);
  });

  it("still declares the server-side key, so this guard cannot be satisfied by deleting the feature", () => {
    const envExample = readFileSync(
      path.join(REPO_ROOT, ".env.example"),
      "utf8",
    );
    expect(envExample).toContain("GEMINI_API_KEY");
  });
});

describe("no web/ source reaches a provider directly", () => {
  const files = sourceFiles(path.join(REPO_ROOT, "web"));

  it("finds files to check — an empty sweep would be a silent pass", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("references no VITE_-prefixed provider key", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const hits = findClientKeyLeaks(
        readFileSync(f, "utf8"),
        FORBIDDEN_CLIENT_VARS,
      );
      if (hits.length) offenders.push(`${path.relative(REPO_ROOT, f)}: ${hits.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });

  it("calls no provider endpoint directly", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const hits = findClientKeyLeaks(
        readFileSync(f, "utf8"),
        FORBIDDEN_ENDPOINTS,
      );
      if (hits.length) offenders.push(`${path.relative(REPO_ROOT, f)}: ${hits.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });
});
