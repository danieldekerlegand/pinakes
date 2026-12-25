import { expect, it } from "vitest";
import { descentRows, kin } from "./descent";

const nodes = [["egypt", -3200], ["phoenician", -1050], ["greek", -800], ["latin", -700], ["cyrillic", 900], ["linear a", -1800], ["linear b", -1400], ["alone", 5]]
  .map(([id, year]) => ({ id: id as string, year: year as number }));
const ties = [["egypt", "phoenician"], ["phoenician", "greek"], ["greek", "latin"], ["greek", "cyrillic"], ["linear a", "linear b"]].map(([from, to]) => ({ from, to }));

it("gives every node a row under its parent, the later children first", () => {
  const families = descentRows(nodes, ties);
  expect(families.map(({ rows }) => rows.map(({ node }) => node.id))).toEqual([
    ["egypt", "phoenician", "greek", "cyrillic", "latin"], ["linear a", "linear b"], ["alone"],
  ]);
});

it("joins two families that share a node, and prefers descent to influence", () => {
  const [family] = descentRows(nodes, [...ties, { from: "linear b", to: "greek", loose: true }]);
  expect(family.rows).toHaveLength(7);
  expect(family.rows.find(({ node }) => node.id === "greek")!.parent).toBe("phoenician");
  expect(family.extra).toEqual([{ from: "linear b", to: "greek", loose: true }]);
});

it("survives a ring", () => {
  const families = descentRows(nodes.slice(0, 2), [{ from: "egypt", to: "phoenician" }, { from: "phoenician", to: "egypt" }]);
  expect(families.flatMap(({ rows }) => rows)).toHaveLength(2);
});

it("finds what a node goes back to and what came of it, not its cousins", () => {
  expect(kin("latin", ties)).toEqual(new Set(["latin", "greek", "phoenician", "egypt"]));
  expect(kin("greek", ties)).toEqual(new Set(["greek", "phoenician", "egypt", "latin", "cyrillic"]));
});
