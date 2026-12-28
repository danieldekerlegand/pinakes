import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { titleOf } from "./page-titles";

const source = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("the title of a page", () => {
  it("is there for every route", () => {
    const routes = [...source("App.tsx").matchAll(/<Route path="([^"]+)"(?!><Redirect)/g)].map(([, path]) => path).filter((path) => path !== "/");
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.filter((path) => titleOf(path, "") === "Page not found")).toEqual([]);
  });

  it("is there for every view and panel in the menu", () => {
    const menu = source("components/AppSidebar.tsx");
    const asked = [...menu.matchAll(/\{ (view|section): "([^"]+)", label/g)].map(([, kind, id]) => `?${kind === "view" ? "view" : "panel"}=${id}`);
    expect(asked.length).toBeGreaterThan(15);
    expect(asked.filter((search) => !titleOf("/", search))).toEqual([]);
    expect(titleOf("/", "")).toBeUndefined();
    expect(titleOf("/no-such-page", "")).toBe("Page not found");
  });
});
