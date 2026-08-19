/**
 * The scripted bootstrap, and the queries it has to make renderable (121 US-3).
 *
 * `infra/wikibase-bootstrap-ontology.py` derives the ontology from
 * `contracts/wikibase-mapping.json`, so the two claims worth testing are that it stays
 * TOTAL over the contract (a property added to the mapping must be created, or the
 * fixtures that use it render into a query returning nothing) and that it is
 * REPRODUCIBLE (a second deployment reaches an equivalent ontology).
 *
 * Both are checked by running the script itself rather than by re-implementing it here:
 * `--dry-run` prints the plan and `--self-test` bootstraps two independent in-memory
 * instances plus a warm re-run. That is what lets the merge gate — which has no Docker —
 * check a claim about a Wikibase deployment. `infra/measure-wikibase-us3.sh` proves the
 * same thing against real MediaWiki, whose label uniqueness and id minting the in-memory
 * stand-in only models.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  WIKIBASE_MAPPING,
  referencedQueries,
} from "@contracts/wikibase-mapping";
import {
  loadWikibaseQuery,
  renderWikibaseQuery,
  type WikibaseIdMap,
} from "./wikibase-roundtrip.ts";

const REPO_ROOT = process.cwd();
const SCRIPT = WIKIBASE_MAPPING.bootstrap.script;

/** Run the bootstrap in a mode that touches no network, and parse what it printed. */
function bootstrap(mode: "--dry-run" | "--self-test"): Record<string, unknown> {
  const stdout = execFileSync("python3", [SCRIPT, mode], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

interface PlanProperty {
  key: string;
  label: string;
  datatype: string;
}
interface PlanItem {
  group: string;
  key: string;
  label: string;
  description: string;
}
interface Plan {
  mappingVersion: string;
  properties: PlanProperty[];
  items: PlanItem[];
  fingerprint: string;
}

const plan = bootstrap("--dry-run") as unknown as Plan;

/**
 * A deployment's id map, standing in for `build/wikibase-us3/ontology.json`. The ids are
 * fabricated on purpose: a fixture must render against ANY deployment's numbering, so a
 * test that used one recorded machine's ids would be testing that machine.
 */
const idMap: WikibaseIdMap = {
  concept: "http://localhost:8181",
  properties: Object.fromEntries(plan.properties.map((p, i) => [p.key, `P${i + 1}`])),
  items: Object.fromEntries(
    plan.items.map((item, i) => [`${item.group}:${item.key}`, `Q${i + 1}`]),
  ),
};

describe("the ontology bootstrap is derived from the contract (121 US-3 AC-2)", () => {
  it("plans exactly the properties the mapping declares, with their datatypes", () => {
    expect(plan.mappingVersion).toBe(WIKIBASE_MAPPING.version);
    expect(plan.properties.map((p) => p.key)).toEqual(
      WIKIBASE_MAPPING.properties.map((p) => p.key),
    );
    for (const declared of WIKIBASE_MAPPING.properties) {
      const planned = plan.properties.find((p) => p.key === declared.key)!;
      expect(planned.label, declared.key).toBe(declared.label);
      expect(planned.datatype, declared.key).toBe(declared.datatype);
    }
  });

  it("plans every class item of every group, under the group's label pattern", () => {
    const planned = new Map(plan.items.map((item) => [`${item.group}:${item.key}`, item]));
    let members = 0;
    for (const group of WIKIBASE_MAPPING.itemClasses) {
      for (const member of group.members) {
        members += 1;
        const entry = planned.get(`${group.group}:${member.key}`);
        expect(entry, `${group.group}:${member.key}`).toBeDefined();
        expect(entry!.label).toBe(member.label);
        expect(entry!.label).toBe(group.labelPattern.replace("{key}", member.key));
        // Descriptions are clamped to what Wikibase will actually store.
        expect(entry!.description.length).toBeLessThanOrEqual(
          WIKIBASE_MAPPING.bootstrap.descriptionLimit,
        );
        expect(member.description.startsWith(entry!.description.replace(/…$/, ""))).toBe(
          true,
        );
      }
    }
    expect(plan.items).toHaveLength(members);
  });

  it("is deterministic: the same contract plans the same fingerprint", () => {
    const again = bootstrap("--dry-run") as unknown as Plan;
    expect(again.fingerprint).toBe(plan.fingerprint);
    expect(again.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reaches an equivalent ontology on every empty instance", () => {
    const verdict = bootstrap("--self-test") as unknown as {
      equivalent: boolean;
      identicalIdsFreshPair: boolean;
      identicalIdsOffsetPair: boolean;
      differences: string[];
      instances: { instance: string; fingerprint: string; created: Record<string, number> }[];
      warmRerun: { created: Record<string, number>; sameIds: boolean };
      plan: { fingerprint: string; properties: number; items: number };
    };

    expect(verdict.equivalent).toBe(true);
    expect(verdict.differences).toEqual([]);
    expect(new Set(verdict.instances.map((i) => i.fingerprint)).size).toBe(1);
    // What the instances hold IS what the contract planned.
    expect(verdict.instances[0].fingerprint).toBe(verdict.plan.fingerprint);
    expect(verdict.plan.fingerprint).toBe(plan.fingerprint);
    // Both instances built the whole ontology from empty.
    for (const instance of verdict.instances) {
      expect(instance.created).toEqual({
        properties: plan.properties.length,
        items: plan.items.length,
      });
    }
    // Two instances that start from the same empty state reach the same ids, because
    // creation order is the contract's order — that is AC-2's "a fresh deployment
    // reaches the same property ids", and `infra/measure-wikibase-us3.sh` observes it
    // against real MediaWiki too.
    expect(verdict.identicalIdsFreshPair).toBe(true);
    // An instance that has already minted entities for something else does NOT, which
    // is why equivalence is defined on the shape and never on the ids.
    expect(verdict.identicalIdsOffsetPair).toBe(false);
  });

  it("creates nothing on a warm re-run, and returns the same ids", () => {
    const verdict = bootstrap("--self-test") as unknown as {
      warmRerun: { created: Record<string, number>; sameIds: boolean };
    };
    expect(verdict.warmRerun.created).toEqual({ properties: 0, items: 0 });
    expect(verdict.warmRerun.sameIds).toBe(true);
  });

  it("keeps the rubric priors in the rubric, not in the mapping", () => {
    const priors = WIKIBASE_MAPPING.bootstrap.confidencePriors;
    expect(priors.source).toBe("contracts/confidence-rubric.json");
    // The prior is written with its own property, never with the claim-confidence one.
    expect(priors.property).not.toBe(
      WIKIBASE_MAPPING.provenance.confidenceRubricHome.valueProperty,
    );
    const mappingText = JSON.stringify(WIKIBASE_MAPPING.itemClasses);
    expect(mappingText).not.toMatch(/"prior"/);
  });
});

describe("the committed fixtures render against the bootstrapped ontology (121 US-3)", () => {
  it("every query the mapping references exists on disk", () => {
    const queries = referencedQueries();
    expect(queries.length).toBeGreaterThanOrEqual(6);
    for (const path of queries) {
      expect(existsSync(resolve(REPO_ROOT, path)), path).toBe(true);
    }
  });

  it("every placeholder resolves to something the bootstrap creates", () => {
    for (const path of referencedQueries()) {
      const template = loadWikibaseQuery(path.split("/").pop()!);
      // Bindings are supplied per case; substitute a marker so a MISSING `{{V:…}}`
      // still fails, while an unresolved `{{P:…}}`/`{{Q:…}}` fails for the reason
      // this test exists: the bootstrap would not create that property.
      const bindings = Object.fromEntries(
        [...template.matchAll(/\{\{V:([^}]+)\}\}/g)].map((m) => [m[1], "BOUND"]),
      );
      const rendered = renderWikibaseQuery(template, { ...idMap, bindings });
      expect(rendered, path).not.toMatch(/\{\{/);
      expect(rendered, path).toMatch(/^PREFIX wd:/m);
    }
  });

  it("binds every `{{V:…}}` a hard-slice case's query declares", () => {
    for (const entry of WIKIBASE_MAPPING.hardSlice.cases) {
      for (const query of entry.queries) {
        const template = loadWikibaseQuery(query.query.split("/").pop()!);
        const needed = new Set(
          [...template.matchAll(/\{\{V:([^}]+)\}\}/g)].map((m) => m[1]),
        );
        expect(
          [...needed].filter((name) => !(name in query.bindings)),
          `${entry.key} → ${query.query}`,
        ).toEqual([]);
        // …and no binding the query has no slot for, which would silently do nothing.
        expect(
          Object.keys(query.bindings).filter((name) => !needed.has(name)),
          `${entry.key} → ${query.query}`,
        ).toEqual([]);
        expect(() =>
          renderWikibaseQuery(template, { ...idMap, bindings: query.bindings }),
        ).not.toThrow();
      }
    }
  });
});
