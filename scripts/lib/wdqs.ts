import { spawnSync } from "node:child_process";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

/** Runs a SPARQL query on Wikidata through the engine's rate-limited HTTP client. */
export function queryWikidata<Binding>(query: string): Binding[] {
  const run = spawnSync("uv", ["run", "--all-packages", "python", "-m", "pinakes_engine.acquire.wdqs"], {
    cwd: REPO_ROOT,
    input: query,
    encoding: "utf8",
    maxBuffer: 1 << 30,
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`Wikidata query failed: ${run.stderr.trim().split("\n").pop()}`);
  return JSON.parse(run.stdout) as Binding[];
}
