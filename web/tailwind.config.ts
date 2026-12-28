import type { Config } from "tailwindcss";
import path from "path";
import colors from "tailwindcss/colors";
import plugin from "tailwindcss/plugin";

// Content globs are resolved against `process.cwd()` (the repo root), not
// against this file, so anchor them absolutely — the config moved into `web/`
// in 20-repo-restructure US-2. Tailwind loads TS configs through jiti (CJS), so
// `__dirname` is available here.
const WEB_ROOT = __dirname;

/** The colours that carry meaning. Each is a variable in `src/index.css`, with a value per theme. */
const TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "highlight",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "success",
  "warning",
  "error",
  "surface",
  "surface-variant",
];
const token = (name: string) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

/** Tints that tell kinds of record apart. In the dark theme text takes a lighter step, and a fill is the hue laid thinly over the card. */
const HUES = ["red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose", "stone"] as const;
type Steps = Record<number, number>;
const TEXT_IN_DARK: Steps = { 500: 400, 600: 400, 700: 300, 800: 200, 900: 100, 950: 50 };
/** Per cent of the hue in a dark fill. */
const FILL_IN_DARK: Steps = { 50: 10, 100: 18, 200: 30, 300: 45 };
const themed = (steps: Steps) =>
  Object.fromEntries(HUES.map((hue) => [hue, Object.fromEntries(Object.keys(steps).map((step) => {
    const name = steps === TEXT_IN_DARK ? "text" : "fill";
    return [step, `color-mix(in srgb, var(--${name}-${hue}-${step}) calc(<alpha-value> * 100%), transparent)`];
  }))]));
const tint = (hue: (typeof HUES)[number], name: "text" | "fill", step: string, inDark: number, dark: boolean) => {
  const ramp = colors[hue] as Record<string, string>;
  if (!dark) return ramp[step];
  return name === "text" ? ramp[inDark] : `color-mix(in srgb, ${ramp[500]} ${inDark}%, var(--card))`;
};
const hueVariables = (dark: boolean) =>
  Object.fromEntries(([["text", TEXT_IN_DARK], ["fill", FILL_IN_DARK]] as const).flatMap(([name, steps]) =>
    HUES.flatMap((hue) => Object.entries(steps).map(([step, inDark]) =>
      [`--${name}-${hue}-${step}`, tint(hue, name, step, inDark, dark)]))));

export default {
  darkMode: ["class"],
  content: [
    path.join(WEB_ROOT, "index.html"),
    path.join(WEB_ROOT, "src/**/*.{js,jsx,ts,tsx}"),
  ],
  theme: {
    extend: {
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      colors: {
...Object.fromEntries(TOKENS.map((name) => [name, token(name)])),
      },
      textColor: themed(TEXT_IN_DARK),
      backgroundColor: themed(FILL_IN_DARK),
      gradientColorStops: themed(FILL_IN_DARK),
      borderColor: themed(FILL_IN_DARK),
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [
    plugin(({ addBase, addVariant }) => {
      // A phone held sideways
      addVariant("low", "@media (max-height: 500px)");
      addBase({ ":root": hueVariables(false), ".dark": hueVariables(true) });
    }),
    require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
