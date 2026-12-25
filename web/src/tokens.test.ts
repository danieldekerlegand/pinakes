import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const css = readFileSync(resolve(__dirname, "index.css"), "utf8");
const theme = (rule: RegExp) =>
  Object.fromEntries([...css.match(rule)![1].matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe.each([
  ["light", theme(/^:root \{([^}]*)\}/m)],
  ["dark", theme(/^\.dark \{([^}]*)\}/m)],
])("%s theme", (_name, colours) => {
  const text = ["foreground", "muted-foreground", "primary", "highlight", "destructive", "success", "warning", "error"];
  const grounds = ["background", "card", "popover", "muted", "surface-variant"];

  it.each(text)("%s can be read on every ground", (ink) => {
    for (const ground of grounds) {
      expect(contrast(colours[ink], colours[ground]), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["primary", "secondary", "destructive", "accent", "card", "popover"])("%s carries its own text", (fill) => {
    expect(contrast(colours[`${fill}-foreground`], colours[fill])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("classes in the pages", () => {
  const files = execFileSync("git", ["ls-files", "web/src/*.tsx"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !f.includes(".test."));

  it("name no grey and no dark variant of their own: the tokens change with the theme", () => {
    const own = files.flatMap((file) =>
      (readFileSync(resolve(root, file), "utf8").match(/(?<![\w-])(?:(?:bg|text|border|divide|ring|fill|stroke|from|to|via)-(?:gray|slate|zinc|neutral)-\d+|dark:[a-z][\w:-]*|bg-white(?![\w/-]))/g) ?? [])
        .map((name) => `${file}: ${name}`),
    );
    expect(own).toEqual([]);
  });
});
