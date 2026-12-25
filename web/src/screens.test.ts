import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LEFT_OUT, SCREENS } from "../../e2e/screens/screens";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf-8");
const addresses = Object.values(SCREENS);

it("photographs every route, or says why not", () => {
  const routes = [...read("./App.tsx").matchAll(/<Route path="([^"]+)"/g)].map((match) => match[1]);
  expect(routes.length).toBeGreaterThan(20);
  const shown = (route: string) => {
    const pattern = new RegExp(`^${route.replace(/:\w+/g, "[^/]+")}$`);
    return addresses.some((address) => pattern.test(address.split("?")[0]));
  };
  expect(routes.filter((route) => !shown(route)).sort()).toEqual(Object.keys(LEFT_OUT).sort());
});

it("photographs everything the sidebar opens", () => {
  const sidebar = read("./components/AppSidebar.tsx");
  const [views, sections] = sidebar.split("const DATA_SECTIONS");
  const ids = (source: string) => [...source.matchAll(/\{ id: "([^"]+)"/g)].map((match) => match[1]);
  const missing = [
    ...ids(views).map((id) => `view=${id}`),
    ...ids(sections).map((id) => `panel=${id}`),
  ].filter((query) => !addresses.some((address) => new RegExp(`[?&]${query}(&|$)`).test(address)));
  expect(missing).toEqual([]);
});
