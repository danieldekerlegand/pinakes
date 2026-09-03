#!/usr/bin/env node
/**
 * scripts/dead-code-scan.mjs — TS/JS module reachability scan (900-dead-code-paydown US-1).
 *
 * Builds the module graph over every git-tracked .ts/.tsx/.js/.jsx/.mjs file and walks it
 * from the real entry points, then prints what it never reached. This is the SEARCH behind
 * `docs/explanation/dead-code-inventory-us1.md`: run it to re-derive that list, or to re-check a
 * candidate before deleting it.
 *
 *   node scripts/dead-code-scan.mjs
 *
 * Roots (what "live" means here):
 *   - web/src/main.tsx, the client entry `web/index.html` loads
 *   - every *.test.ts / *.spec.ts — code a test exercises is NOT dead
 *   - the vite/vitest/playwright/tailwind/postcss configs
 *   - every .ts/.mjs/.js named in a package.json script
 *   - every repo path matched inside a .sh/.yml/.md/.py file, so a hand-run script
 *     documented in a CLAUDE.md counts as reached
 *
 * Edge specifiers it follows: static import/export-from, dynamic import(), bare side-effect
 * import, require(), vi.mock(), and `new Worker(new URL('...', import.meta.url))`.
 *
 * KNOWN LIMITS (see docs/explanation/dead-code-inventory-us1.md "Limits of the method"):
 * it is regex-based, not a type-aware graph, so it resolves modules but NOT symbols — a file
 * counts as reached when anything imports it, even if every export it holds is unused. It
 * cannot see consumers outside this repo, nor a path assembled at runtime.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const files = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n');
const SRC = new Set(files.filter(f => /\.(ts|tsx|js|jsx|mjs)$/.test(f)));

const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js'];
function resolveSpec(spec, fromFile) {
  let base;
  if (spec.startsWith('.')) base = path.posix.join(path.posix.dirname(fromFile), spec);
  else if (spec.startsWith('@contracts/')) base = 'contracts/' + spec.slice('@contracts/'.length);
  else if (spec.startsWith('@/')) base = 'web/src/' + spec.slice(2);
  else return null; // bare package
  base = path.posix.normalize(base);
  for (const e of EXT) { const c = base + e; if (SRC.has(c)) return c; }
  // .js -> .ts rewrite
  if (base.endsWith('.js')) { const c = base.slice(0, -3) + '.ts'; if (SRC.has(c)) return c; }
  return { missing: base };
}

const IMPORT_RE = /(?:^|[^\w$])(?:import|export)\s*(?:[\s\S]*?)\bfrom\s*['"]([^'"]+)['"]|(?:^|[^\w$])import\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[^\w$])import\s*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)|\bvi\.mock\s*\(\s*['"]([^'"]+)['"]|\bnew\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g;

const deps = new Map();
const missing = [];
for (const f of SRC) {
  const txt = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const out = new Set();
  for (const m of txt.matchAll(IMPORT_RE)) {
    const spec = m[1] || m[2] || m[3] || m[4] || m[5] || m[6];
    if (!spec) continue;
    const r = resolveSpec(spec, f);
    if (!r) continue;
    if (typeof r === 'string') out.add(r);
    else missing.push([f, spec]);
  }
  deps.set(f, out);
}

// Roots
const roots = new Set();
const add = f => { if (SRC.has(f)) roots.add(f); else console.error('ROOT MISSING: ' + f); };
add('web/src/main.tsx');
for (const f of SRC) {
  if (/\.test\.(ts|tsx)$/.test(f)) add(f);
  if (/\.spec\.(ts|tsx)$/.test(f)) add(f);
  if (/(^|\/)(vite|vitest|playwright|tailwind|postcss)\.config\.(ts|js|mjs)$/.test(f)) add(f);
}
// package.json script entry points
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const cmd of Object.values(pkg.scripts)) {
  for (const m of cmd.matchAll(/(?:tsx|node|vite build --config|--config)\s+([\w./-]+\.(?:ts|mjs|js))/g)) add(m[1]);
}
// shell scripts + CI + docs may invoke tsx scripts/foo.ts
const shellish = files.filter(f => /\.(sh|ya?ml|md|py)$/.test(f) || f.startsWith('.githooks/'));
for (const f of shellish) {
  let txt; try { txt = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { continue; }
  for (const m of txt.matchAll(/\b((?:scripts|web|contracts|engine|e2e)\/[\w./-]+\.(?:ts|tsx|mjs|js))\b/g)) {
    if (SRC.has(m[1])) roots.add(m[1]);
  }
}

// BFS
const seen = new Set();
const q = [...roots];
while (q.length) {
  const f = q.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  for (const d of deps.get(f) || []) if (!seen.has(d)) q.push(d);
}

const unreached = [...SRC].filter(f => !seen.has(f)).sort();
console.log('# total TS/JS source files: ' + SRC.size);
console.log('# roots: ' + roots.size);
console.log('# reachable: ' + seen.size);
console.log('# UNREACHED: ' + unreached.length);
for (const f of unreached) console.log('  ' + f);
if (missing.length) {
  console.log('\n# UNRESOLVED relative/alias specifiers (' + missing.length + '):');
  for (const [f, s] of missing) console.log('  ' + f + ' -> ' + s);
}
