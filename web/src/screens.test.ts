import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LEFT_OUT, SCREENS } from "../../e2e/screens/screens";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf-8");
const addresses = Object.values(SCREENS);

it("photographs every route, or says why not", () => {
  const routes = [...read("./App.tsx").matchAll(/<Route\b[^>]*?\bpath="([^"]+)"/g)].map((match) => match[1]);
  expect(routes.length).toBeGreaterThan(20);
  const shown = (route: string) => {
    const pattern = new RegExp(`^${route.replace(/:\w+/g, "[^/]+")}$`);
    return addresses.some((address) => pattern.test(address.split("?")[0]));
  };
  expect(routes.filter((route) => !shown(route)).sort()).toEqual(Object.keys(LEFT_OUT).sort());
});

it("photographs everything the sidebar opens", () => {
  const sidebar = read("./components/AppSidebar.tsx");
  const ids = (kind: string) => [...sidebar.matchAll(new RegExp(`href: "/\\?${kind}=([^"]+)"`, "g"))].map((match) => match[1]);
  expect(ids("view").length + ids("panel").length).toBeGreaterThan(15);
  const branches = [...read("./pages/dashboard.tsx").matchAll(/activeSection === '([\w-]+)'/g)].map((m) => m[1]);
  const missing = [
    ...new Set(branches.map((id) => `panel=${id}`)),
    ...ids("view").map((id) => `view=${id}`),
    ...ids("panel").map((id) => `panel=${id}`),
  ].filter((query) => !addresses.some((address) => new RegExp(`[?&]${query}(&|$)`).test(address)));
  expect(missing).toEqual([]);
});
