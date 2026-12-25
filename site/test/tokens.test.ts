import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, test } from "vitest";
import { ORB_COLORS } from "../../web/src/lib/orb";

const repo = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");

type Color = [r: number, g: number, b: number, alpha: number];
const themes = ["light", "dark"] as const;
const css = read("docs/design/tokens.css");
const tokens = Object.fromEntries(
  [...css.matchAll(/^ {2}--([\w-]+): (.+);$/gm)].map(([, name, value]) => [name!, value!]),
);

function parse(value: string): Color {
  const hex = /^#(\w{6})$/.exec(value)?.[1];
  if (hex) return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(1) as Color;
  return /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value)!.slice(1).map(Number) as Color;
}

function color(name: string, theme: (typeof themes)[number]): Color {
  const pair = /^light-dark\((.+), ((?:#|rgb).+)\)$/.exec(tokens[name]!);
  return parse(pair ? pair[theme === "light" ? 1 : 2]! : tokens[name]!);
}

const over = (top: Color, below: Color) =>
  below.map((c, i) => (i < 3 ? top[i]! * top[3] + c * (1 - top[3]) : 1)) as Color;

function luminance(of: Color): number {
  const [r, g, b] = of.slice(0, 3).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of text or a mark on layers, the lowest first. */
function contrast(theme: (typeof themes)[number], front: string, ...layers: string[]): number {
  const back = layers.map((name) => color(name, theme)).reduce((below, top) => over(top, below));
  const [a, b] = [luminance(over(color(front, theme), back)), luminance(back)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe.each(themes)("in the %s theme", (theme) => {
  const surfaces = [
    ["canvas"], ["canvas-glow"], ["canvas-tint"],
    ["canvas", "glass"], ["canvas", "sheet"], ["canvas-tint", "glass", "well"], ["canvas", "sheet", "well"],
  ];
  it.each(["ink", "ink-2", "accent-ink", "amber-ink", "stop-ink", "ok-ink"])("%s is readable", (name) => {
    for (const surface of surfaces) {
      expect(contrast(theme, name, ...surface), surface.join()).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ["primary-on", "primary"], ["amber-on", "amber"], ["amber-ink", "amber-soft"], ["ink", "amber-soft"],
    ["stop-on", "stop"], ["stop-ink", "stop-soft"], ["ink", "bubble"], ["ink", "control"], ["ink", "control-hover"],
    ["ink", "raised"],
  ])("%s is readable on %s", (front, back) => {
    expect(contrast(theme, front, back)).toBeGreaterThanOrEqual(4.5);
  });

  // The site's warm section: its wash lies between the canvas and sand.
  it.each(["sand", "clay-soft"])("text is readable on %s", (ground) => {
    for (const name of ["ink", "ink-2", "clay-ink"]) expect(contrast(theme, name, ground), name).toBeGreaterThanOrEqual(4.5);
  });

  it("clay-ink is readable on the page", () => {
    for (const surface of ["canvas", "canvas-glow", "canvas-tint"]) {
      expect(contrast(theme, "clay-ink", surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["accent", "stop", "ok", "ink-3"])("%s shows as a mark", (name) => {
    expect(contrast(theme, name, "canvas")).toBeGreaterThanOrEqual(name === "stop" && theme === "dark" ? 2.9 : 3);
  });
});

test("the armed frame shows on what lies next to it, in both themes, and is not the accent", () => {
  expect(contrast("dark", "amber", "canvas")).toBeGreaterThan(3);
  for (const theme of themes) {
    expect(contrast(theme, "amber", "accent")).toBeGreaterThan(1.5);
    expect(contrast(theme, "stop", "accent")).toBeGreaterThan(1.3);
  }
});

/** A mix in sRGB; the page mixes in oklab, which comes close enough for two warm tones. */
const mix = (a: Color, b: Color, share: number) => a.map((v, i) => v * share + b[i]! * (1 - share)) as Color;

test("the keyboard's card is readable at its lightest, where clay shines through the umber", () => {
  const css = read("site/src/style.css");
  const share = Number(/var\(--clay\) (\d+)%, var\(--umber\)/.exec(css)![1]) / 100;
  const ground = luminance(mix(color("clay", "light"), color("umber", "light"), share));
  for (const name of ["cream", "umber-ink", "honey"]) {
    expect((luminance(color(name, "light")) + 0.05) / (ground + 0.05), name).toBeGreaterThanOrEqual(4.5);
  }
});

test("the warm colours are earth, not the red of STOP", () => {
  for (const theme of themes) {
    for (const name of ["clay", "honey", "umber", "umber-ink", "cream", "sand", "clay-soft", "clay-ink"]) {
      expect(hue(color(name, theme)), name).toBeGreaterThan(17);
      expect(hue(color(name, theme)), name).toBeLessThan(45);
    }
    // Clay is the only one strong enough to be taken for it.
    expect(hue(color("clay", theme)) + 360 - hue(color("stop", theme))).toBeGreaterThan(25);
  }
});

/** 0 is red, 120 green, 240 blue. */
function hue([r, g, b]: Color): number {
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI + (g < b ? 360 : 0);
}

test.each(themes)("in the %s theme only STOP and errors are red, only control amber, blue is the accent and the rest is neutral", (theme) => {
  for (const name of ["primary", "accent", "accent-ink"]) {
    expect(hue(color(name, theme)), name).toBeGreaterThan(190);
    expect(hue(color(name, theme)), name).toBeLessThan(220);
  }
  const neutral = ["canvas", "canvas-glow", "canvas-tint", "ink", "ink-2", "ink-3", "control", "control-hover", "raised", "bubble", "glass", "sheet"];
  for (const name of neutral) {
    const [r, g, b] = color(name, theme);
    expect(Math.max(r, g, b) - Math.min(r, g, b), name).toBeLessThanOrEqual(8);
  }
  for (const name of ["amber", "amber-ink", "amber-soft"]) {
    expect(hue(color(name, theme)), name).toBeGreaterThan(30);
    expect(hue(color(name, theme)), name).toBeLessThan(50);
  }
  for (const name of ["stop", "stop-ink", "stop-soft"]) {
    const fromRed = Math.min(hue(color(name, theme)), 360 - hue(color(name, theme)));
    expect(fromRed, name).toBeLessThan(15);
  }
});

test("the orb and the page have the same colours", () => {
  for (const [mode, colors] of Object.entries(ORB_COLORS)) expect(tokens[`orb-${mode}`]).toBe(colors);
  const files = readdirSync(join(repo, "web/src"), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(tsx|css)$/.test(name) && !/demo|test/.test(name));
  expect(files.length).toBeGreaterThan(15);
  for (const name of files) expect(read(`web/src/${name}`), name).not.toMatch(/#[0-9a-f]{6}\b/i);
});

test("DESIGN.md gives the same values", () => {
  const rows = [...read("docs/design/DESIGN.md").matchAll(/^\| `([\w-]+)` \| `(#[^`]+)` \| (?:`(#\w+)` \|)?/gm)];
  expect(rows.length).toBeGreaterThan(25);
  for (const [, name, light, dark] of rows) {
    const same = tokens[name!] === light || tokens[name!] === `light-dark(${light}, ${dark})`;
    expect(same, name).toBe(true);
  }
});
