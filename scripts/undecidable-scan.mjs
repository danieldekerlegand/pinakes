#!/usr/bin/env node
/**
 * undecidable-scan — the four measurements behind `docs/explanation/dead-code-undecidable-us3.md`.
 *
 * `scripts/dead-code-scan.mjs` answers "which MODULES does nothing reach?". This answers the
 * four questions that survive it, each of which a module graph cannot settle on its own:
 *
 *   routes   — API routes with no caller inside this repo (the client builds URLs at runtime,
 *              so the naive literal count is modelled down, and the result is still a LOWER bound)
 *   tests    — modules whose ONLY importers are test files (alive by this tasklist's rule,
 *              but shipped to nobody)
 *   exports  — exported TS symbols no other file in the tree names (the symbol-level gap the
 *              module-level scan cannot see)
 *   python   — public module-level defs no other module or test names, split by how they are
 *              reached (framework-invoked route handler / decorated / `__all__` / plain)
 *
 * Usage:
 *   node scripts/undecidable-scan.mjs            # all four
 *   node scripts/undecidable-scan.mjs routes     # one section
 *   node scripts/undecidable-scan.mjs --list     # print every member, not just the counts
 *
 * Nothing here decides anything: it prints candidates for a human to read. Every number it
 * emits is quoted in the US-3 report, so a reviewer re-runs this rather than trusting it.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const LIST = args.includes("--list");
const only = args.filter((a) => !a.startsWith("--"));
const wants = (name) => only.length === 0 || only.includes(name);

const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const read = (f) => {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
const isTest = (f) => f.includes(".test.") || f.includes(".spec.");
const word = (name) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);

// ── routes: registered paths vs paths this repo's own callers can produce ────────
function routes() {
  const routerFiles = tracked.filter((f) => f.startsWith("services/api/src/pinakes/routers/"));
  const declared = new Set();
  for (const f of routerFiles) {
    for (const m of read(f).matchAll(/@router\.(?:get|post|put|delete|patch)\("([^"]+)"/g)) {
      declared.add(m[1]);
    }
  }

  // Every path shape the in-repo callers can assemble. Two forms produce a URL here:
  // a literal/template string, and a react-query `queryKey` array whose string parts are
  // joined with "/" by the default query fn in web/src/lib/queryClient.ts.
  const callerFiles = tracked.filter(
    (f) =>
      /^(web|e2e|scripts|test)\//.test(f) && /\.(ts|tsx|js|mjs)$/.test(f),
  );
  const literal = new Set();
  const shapes = new Set();
  const seg = (tok) => {
    const t = tok.trim();
    const q = /^["'](.*)["']$/.exec(t) ?? /^`([^`$]*)`$/.exec(t);
    return q ? q[1] : "*";
  };
  for (const f of callerFiles) {
    const src = read(f);
    for (const m of src.matchAll(/["'`](\/api\/[^"'`\s]*)["'`]/g)) {
      literal.add(m[1].replace(/\$\{[^}]*\}/g, "*").split("?")[0].replace(/\/$/, ""));
    }
    for (const m of src.matchAll(/queryKey:\s*\[([\s\S]*?)\]/g)) {
      const body = m[1];
      if (!body.includes("/api/")) continue;
      const parts = [];
      let depth = 0;
      let cur = "";
      for (const ch of body) {
        if ("([{".includes(ch)) depth++;
        if (")]}".includes(ch)) depth--;
        if (ch === "," && depth === 0) {
          parts.push(cur);
          cur = "";
        } else cur += ch;
      }
      parts.push(cur);
      const segs = parts
        .filter((p) => p.trim() && !p.trim().startsWith("{"))
        .map(seg);
      if (!segs.length || !segs[0].startsWith("/api")) continue;
      shapes.add("/" + segs.map((s) => s.replace(/^\/|\/$/g, "")).join("/"));
    }
  }

  const norm = (p) => p.replace(/\{[^}]*\}/g, "*").split("?")[0].replace(/\/$/, "");
  const literals = [...literal].map(norm);
  const all = [...new Set([...literals, ...[...shapes].map(norm)])];
  const matches = (route, pool) => {
    const n = norm(route).split("/");
    return pool.some((c) => {
      const p = c.split("/");
      return p.length === n.length && p.every((a, i) => a === n[i] || a === "*" || n[i] === "*");
    });
  };

  const declaredList = [...declared].sort();
  const naive = declaredList.filter((r) => !literals.includes(norm(r)));
  const modelled = declaredList.filter((r) => !matches(r, all));
  console.log(`# routes registered by services/api/src/pinakes/routers/: ${declaredList.length}`);
  console.log(`#   no LITERAL occurrence in web/ e2e/ scripts/ test/: ${naive.length}`);
  console.log(
    `#   still unmatched once runtime URL assembly is modelled: ${modelled.length}  (a LOWER bound — the matcher over-matches; see the report)`,
  );
  if (LIST) modelled.forEach((r) => console.log(`  ${r}`));
}

// ── tests: modules whose only importers are test files ──────────────────────────
const TS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
function moduleGraph() {
  const code = tracked.filter((f) => TS_EXTS.some((e) => f.endsWith(e)));
  const src = new Map(code.map((f) => [f, read(f)]));
  const resolve = (spec, from) => {
    let base;
    if (spec.startsWith("@/")) base = "web/src/" + spec.slice(2);
    else if (spec.startsWith("@contracts/")) base = "contracts/" + spec.slice("@contracts/".length);
    else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    else return null;
    for (const e of TS_EXTS) if (src.has(base + e)) return base + e;
    for (const e of TS_EXTS) if (src.has(base + "/index" + e)) return base + "/index" + e;
    return src.has(base) ? base : null;
  };
  const importers = new Map();
  for (const [f, s] of src) {
    for (const m of s.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g)) {
      const t = resolve(m[1], f);
      if (!t || t === f) continue;
      if (!importers.has(t)) importers.set(t, new Set());
      importers.get(t).add(f);
    }
  }
  return { src, importers };
}

function testOnly() {
  const { importers } = moduleGraph();
  const found = [...importers.entries()]
    .filter(([, from]) => from.size > 0 && [...from].every(isTest))
    .map(([t]) => t)
    .sort();
  console.log(`# modules with at least one importer: ${importers.size}`);
  console.log(`#   importers are ALL test files: ${found.length}`);
  const web = found.filter((f) => f.startsWith("web/"));
  console.log(`#   of those, under web/: ${web.length}`);
  if (LIST) found.forEach((f) => console.log(`  ${f}   <- ${[...importers.get(f)].sort().join(", ")}`));
}

// ── exports: TS symbols no other file names ─────────────────────────────────────
function exports_() {
  const files = tracked.filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts"));
  const src = new Map(files.map((f) => [f, read(f)]));
  const decl = /^export\s+(?:async\s+)?(const|function|class|type|interface|enum|let)\s+([A-Za-z_$][\w$]*)/gm;
  let total = 0;
  const dead = [];
  for (const [f, s] of src) {
    const seen = new Set();
    for (const m of s.matchAll(decl)) {
      const [, kind, name] = m;
      if (seen.has(name)) continue;
      seen.add(name);
      total++;
      const re = word(name);
      let used = false;
      for (const [g, t] of src) {
        if (g !== f && re.test(t)) {
          used = true;
          break;
        }
      }
      if (!used) dead.push({ f, name, kind });
    }
  }
  const typey = dead.filter((d) => d.kind === "type" || d.kind === "interface").length;
  console.log(`# exported TS symbols: ${total}`);
  console.log(`#   never named in any OTHER .ts/.tsx file: ${dead.length}`);
  console.log(`#     type-level (type|interface): ${typey}`);
  console.log(`#     value-level (const|function|class|let): ${dead.length - typey}`);
  if (LIST) dead.forEach((d) => console.log(`  ${d.kind.padEnd(9)} ${d.f}:${d.name}`));
}

// ── python: public module-level defs nothing else names ─────────────────────────
function python() {
  const srcFiles = tracked.filter((f) => f.endsWith(".py") && f.includes("/src/"));
  const testFiles = tracked.filter((f) => f.endsWith(".py") && f.includes("/tests/"));
  const src = new Map(srcFiles.map((f) => [f, read(f)]));
  const tests = testFiles.map(read);
  const buckets = {
    "route handler (framework-invoked)": 0,
    "other decorator": 0,
    "re-exported via __all__": 0,
    "plain, no decorator, not in __all__": 0,
  };
  let total = 0;
  const plain = [];
  for (const [f, s] of src) {
    const lines = s.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/.exec(lines[i]);
      if (!m) continue;
      const name = m[1];
      if (name.startsWith("_")) continue;
      total++;
      const re = word(name);
      let used = false;
      for (const [g, t] of src) {
        if (g !== f && re.test(t)) {
          used = true;
          break;
        }
      }
      if (!used) used = tests.some((t) => re.test(t));
      if (used) continue;
      const decorators = [];
      for (let j = i - 1; j >= 0 && lines[j].startsWith("@"); j--) decorators.unshift(lines[j]);
      const allBlock = s.includes("__all__") ? s.slice(s.indexOf("__all__")) : "";
      if (decorators.some((d) => /^@(router|app)\./.test(d))) buckets["route handler (framework-invoked)"]++;
      else if (decorators.length) buckets["other decorator"]++;
      else if (new RegExp(`["']${name}["']`).test(allBlock)) buckets["re-exported via __all__"]++;
      else {
        buckets["plain, no decorator, not in __all__"]++;
        plain.push(`${f}:${name}`);
      }
    }
  }
  const unused = Object.values(buckets).reduce((a, b) => a + b, 0);
  console.log(`# public module-level defs under */src/**.py: ${total}`);
  console.log(`#   never named by another module or any test: ${unused}`);
  for (const [k, v] of Object.entries(buckets)) console.log(`#     ${k}: ${v}`);
  if (LIST) plain.forEach((p) => console.log(`  ${p}`));
}

if (wants("routes")) routes();
if (wants("tests")) testOnly();
if (wants("exports")) exports_();
if (wants("python")) python();
