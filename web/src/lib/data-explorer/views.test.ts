import { describe, expect, it } from "vitest";
import { flow, group, lngLat, nest, VIEWS, year, type Row } from "./views";
import type { ChordModel, FlowModel, HeatmapModel, MapModel, NetworkModel, TimelineModel, TreeModel } from "./models";

const byId = (id: string) => id;
const draw = <M>(dataset: string, type: keyof (typeof VIEWS)[string], rows: Row[]) => {
  const view = VIEWS[dataset][type]!(rows, byId);
  return { ...view, model: view.model as M };
};

describe("reading fields", () => {
  it("treats the loaders' stand-ins for missing values as missing", () => {
    expect(year(0)).toBeNull();
    expect(year(null)).toBeNull();
    expect(year(-3100)).toBe(-3100);
    expect(lngLat(null)).toBeNull();
  });

  it("puts longitude first, from either form the API uses", () => {
    expect(lngLat({ lat: 30, lng: 31 })).toEqual([31, 30]);
    expect(lngLat([30, 31])).toEqual([31, 30]);
  });

  it("keeps a place on the equator or the prime meridian", () => {
    expect(lngLat({ lat: 0, lng: 32 })).toEqual([32, 0]);
    expect(lngLat({ lat: 51, lng: 0 })).toEqual([0, 51]);
  });
});

describe("flow", () => {
  it("counts one unit per record and folds the tail into Other", () => {
    const paths = [["a", "x"], ["a", "x"], ["a", "y"], ["b", "x"], ["c", "z"], ["d", "z"]];
    const { nodes, links } = flow(paths, ["From", "To"], 2);
    expect(links.reduce((sum, l) => sum + l.value, 0)).toBe(paths.length);
    expect(nodes.filter((n) => n.column === 0).map((n) => n.label).sort()).toEqual(["Other", "a", "b"]);
    expect(links.find((l) => l.source === "0:a" && l.target === "1:x")?.value).toBe(2);
  });

  it("names the last entry rather than calling it Other", () => {
    const { nodes } = flow([["a", "x"], ["b", "x"], ["c", "x"]], ["From", "To"], 2);
    expect(nodes.map((n) => n.label)).not.toContain("Other");
  });

  it("keeps the same name apart on each side", () => {
    expect(flow([["latin", "latin"]], ["From", "To"]).nodes).toHaveLength(2);
  });
});

describe("nest and group", () => {
  it("sizes a parent by every record under it and roots an orphan", () => {
    const roots = nest([
      { id: "a", parentId: "", label: "A" },
      { id: "b", parentId: "a", label: "B" },
      { id: "c", parentId: "a", label: "C" },
      { id: "e", parentId: "b", label: "E" },
      { id: "d", parentId: "gone", label: "D" },
    ]);
    expect(roots.map((r) => [r.id, r.size])).toEqual([["a", 3], ["d", 1]]);
    expect(roots[0].children.map((r) => [r.id, r.size])).toEqual([["b", 1], ["c", 1]]);
  });

  it("survives records that are each other's parent", () => {
    const roots = nest([
      { id: "a", parentId: "b", label: "A" },
      { id: "b", parentId: "a", label: "B" },
    ]);
    expect(roots).toHaveLength(2);
  });

  it("groups by each key in turn, largest first", () => {
    const tree = group([
      { id: "1", label: "Soba", path: ["Japanese", "Noodle"] },
      { id: "2", label: "Udon", path: ["Japanese", "Noodle"] },
      { id: "3", label: "Pho", path: ["Vietnamese", "Soup"] },
    ]);
    expect(tree.map((t) => [t.label, t.size])).toEqual([["Japanese", 2], ["Vietnamese", 1]]);
    expect(tree[0].children[0].children.map((c) => c.label)).toEqual(["Soba", "Udon"]);
  });
});

describe("what each view says it left out", () => {
  it("leaves cognates and calques out of the etymology Sankey, and says how many", () => {
    const view = draw<FlowModel>("etymology-relations", "sankey", [
      { sourceLanguage: "lat", targetLanguage: "fra", relationType: "inherited" },
      { sourceLanguage: "deu", targetLanguage: "eng", relationType: "cognate" },
      { sourceLanguage: "fra", targetLanguage: "eng", relationType: "calque" },
    ]);
    expect(view.model.links).toHaveLength(1);
    expect(view.caption).toContain("2 cognate and calque pairs are left out");
  });

  it("counts a deity pair once although both records name it", () => {
    const { model } = draw<ChordModel>("deities", "chord", [
      { id: "zeus", mythology: "greek", equivalentDeityIds: ["jupiter"] },
      { id: "jupiter", mythology: "roman", equivalentDeityIds: ["zeus"] },
    ]);
    const [g, r] = [model.names.indexOf("Greek"), model.names.indexOf("Roman")];
    expect([model.matrix[g][r], model.matrix[r][g]]).toEqual([1, 1]);
  });

  it("does not draw a link to a record that is not there", () => {
    const { model } = draw<NetworkModel>("music-traditions", "network", [
      { id: "a", name: "A", relatedTraditions: ["b", "missing", "a"] },
      { id: "b", name: "B", relatedTraditions: ["a"] },
    ]);
    expect(model.links).toHaveLength(1);
  });

  it("leaves undated records off a timeline and marks an open end", () => {
    const view = draw<TimelineModel>("religions", "timeline", [
      { id: "a", name: "A", timeOrigin: 600, timeEnd: null },
      { id: "b", name: "B", timeOrigin: null, timeEnd: null },
    ]);
    expect(view.model.rows).toMatchObject([{ id: "a", start: 600, end: null }]);
    expect(view.caption).toBe(
      "1 of 2 religions, earliest first. The rest have no recorded date. A bar that fades out has no recorded end.",
    );
  });

  it("leaves records without a location off a map", () => {
    const view = draw<MapModel>("cuisines", "map", [
      { name: "Thai", coordinates: { lat: 15, lng: 101 } },
      { name: "Unplaced", coordinates: null },
    ]);
    expect(view.model.points).toMatchObject([{ label: "Thai", lng: 101, lat: 15 }]);
    expect(view.caption).toBe("1 of 2 cuisines. The rest have no recorded location.");
  });

  it("leaves out a civilization with no recorded border", () => {
    const properties = { name: "X", timePeriod: { start: 1, end: 2 } };
    const { model } = draw<MapModel>("civilizations", "map", [
      { properties, geometry: null },
      { properties, geometry: { type: "Polygon", coordinates: [[[10, 10], [20, 10], [20, 20], [10, 10]]] } },
    ]);
    expect(model.areas).toHaveLength(1);
  });

  it("drops families that hold no language", () => {
    const { model } = draw<TreeModel>("language-families", "tree", [
      { id: "f", name: "F", region: "", children: [], languages: [{ id: "l", name: "L" }] },
      { id: "empty", name: "Empty", region: "", children: [], languages: [] },
    ]);
    expect(model.roots.map((r) => r.label)).toEqual(["F"]);
  });

  it("puts every sound inventory in one cell", () => {
    const sounds = (consonants: number, vowels: number) => ({
      consonants: Array(consonants).fill("p"),
      vowels: Array(vowels).fill("a"),
    });
    const { model } = draw<HeatmapModel>("phonological-inventories", "heatmap", [
      sounds(14, 3), sounds(15, 4), sounds(34, 40),
    ]);
    expect(model.cells.flat().reduce((a, b) => a + b, 0)).toBe(3);
    expect([model.cells[0][0], model.cells[1][1], model.cells[4][6]]).toEqual([1, 1, 1]);
  });
});
