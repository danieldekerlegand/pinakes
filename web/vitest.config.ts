import { defineConfig } from "vitest/config";
import path from "path";

// The config file lives in `web/` (20-repo-restructure US-2) but the suite still
// spans the whole repo — `web/`, `scripts/`, `contracts/`, `test/`, `e2e/` —
// so the vitest root stays the repo root. Invoke it via `npm test`, which passes
// `--config web/vitest.config.ts`; a bare `vitest` would find no config and run
// with defaults (no `@`/`@contracts` aliases).
const REPO_ROOT = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  root: REPO_ROOT,
  // tsconfig preserves JSX for Vite's React plugin, which these tests run without.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    globals: true,
    include: ["**/*.test.ts"],
    environment: "node",
    // The `live corpus` suites (export-for-engine, reconciliation-report,
    // export-entity-grounding, export-insimul-pack, import-from-engine,
    // data-quality-scorer) each rebuild the WHOLE canonical export in-process rather
    // than from a fixture — that is what makes them parity tests against the committed
    // snapshots. Vitest's 5s default was sized for a 6.7k-row corpus; the Glottolog
    // substrate ingest (113 US-1) took it to ~19k node rows and they began timing out
    // non-deterministically. 30s is still a real ceiling — a genuine hang fails, a
    // slow-but-working build does not.
    testTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(REPO_ROOT, "web", "src"),
      "@contracts": path.resolve(REPO_ROOT, "contracts"),
    },
  },
});
