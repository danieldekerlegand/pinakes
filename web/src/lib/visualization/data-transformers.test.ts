import { expect, it } from "vitest";
import type { Language, LanguageFamilyWithChildren } from "../../../../contracts/types";
import { NO_FAMILY, transformToNetworkData, transformToTreeData, withFamilyless } from "./data-transformers";
import type { VisualizationFilters } from "./types";

const language = (id: string, familyId: string | null) => ({ id, name: id, familyId, status: "living" }) as Language;
const filters = {
  searchQuery: "", status: [], region: null, dataSource: [], timeRange: [null, null], speakerRange: [null, null],
} as unknown as VisualizationFilters;
const family = {
  id: "f", name: "F", parentId: null, children: [], languages: [{ ...language("a", "f"), historicalVariants: [] }],
} as unknown as LanguageFamilyWithChildren;
const all = withFamilyless([family], [language("a", "f"), language("z", null), language("b", null)]);

it("gathers the languages without a family at the end of the tree", () => {
  const tree = transformToTreeData(all, filters);
  expect(tree.map((node) => node.id)).toEqual(["f", NO_FAMILY]);
  expect(tree[1].children?.map((node) => node.id)).toEqual(["b", "z"]);
});

it("draws no link between languages that share only a missing family", () => {
  const { nodes, links } = transformToNetworkData(all, filters);
  expect(nodes.map((node) => node.id)).toEqual(["f", "a", "b", "z"]);
  expect(links.map((link) => link.target)).toEqual(["a"]);
});

it("adds no group when every language has a family", () => {
  expect(withFamilyless([family], [language("a", "f")])).toEqual([family]);
});
