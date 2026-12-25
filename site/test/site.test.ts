import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COPY, type Lang } from "../src/copy";
import { at, paths, REACHING, REACHING_TALL } from "../src/hand";
import { REPO, renderPage } from "../src/page";

const repo = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const langs: Lang[] = ["vi", "en"];

const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]!);

/** The shape of the copy: keys, list lengths, and no empty strings. */
const shape = (value: unknown): unknown => {
  if (typeof value === "string") return value.trim() ? "text" : "EMPTY";
  if (Array.isArray(value)) return value.map(shape);
  return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, shape(v)]));
};

describe.each(langs)("the %s page", (lang) => {
  const html = renderPage(lang);

  it("names its language and links to the other one", () => {
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html).toContain(lang === "vi" ? 'href="./en/"' : 'href="../"');
    expect(all(html, /<a href="[^"]*" lang="(\w+)"[^>]*aria-current="page"/g)).toEqual([lang]);
  });

  it("loads nothing from another host and allows nothing to", () => {
    const loaded = [
      ...all(html, /<(?:img|script|source)\b[^>]*\bsrc(?:set)?="([^"]+)"/g),
      ...all(html, /<link\b[^>]*\bhref="([^"]+)"/g),
    ];
    expect(loaded.length).toBeGreaterThan(5);
    for (const url of loaded) expect(url).not.toMatch(/^(\w+:)?\/\//);
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/\sstyle="|<style|\son\w+="/); // the CSP would block them
  });

  it("links out only to the repository and the API key page", () => {
    const out = new Set(all(html, /href="(https?:[^"]+)"/g));
    expect([...out].sort()).toEqual([
      "https://aistudio.google.com/apikey",
      REPO,
      `${REPO}/issues`,
      `${REPO}/releases`,
    ]);
  });

  it("has unique ids, working anchors and headings in order", () => {
    const ids = all(html, /\sid="([^"]+)"/g);
    expect(new Set(ids).size).toBe(ids.length);
    for (const anchor of all(html, /href="#([^"]+)"/g)) expect(ids).toContain(anchor);
    const levels = all(html, /<h([1-6])\b/g).map(Number);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.reduce((above, level) => {
      expect(level).toBeLessThanOrEqual(above + 1);
      return level;
    }, 0);
  });

  it("describes every screenshot", () => {
    for (const tag of html.match(/<img\b[^>]*webp[^>]*>/g)!) {
      expect(tag).toMatch(/alt="[^"]{30,}"/);
      expect(tag).toMatch(/width="\d+" height="\d+"/);
    }
  });

  it("keeps the limits of the server's code", () => {
    const live = read("src/skyhand/live.py");
    const timeout = /_CONFIRM_TIMEOUT = (\d+)/.exec(live)![1]!;
    const budget = /max_actions: int = (\d+)/.exec(read("src/skyhand/safety.py"))![1]!;
    const points = COPY[lang].safety.points.flat().join(" ");
    expect(points).toContain(` ${timeout} `);
    expect(points).toContain(` ${budget} `);
  });

  it("is honest about what is not locked and when history can be deleted", () => {
    const { safety, privacy, install, limits } = COPY[lang];
    expect(safety.open.items.join(" ")).toContain("Backspace");
    // Backspace needs approval in one case only; if that changes, so must the page.
    expect(safety.asked.items.join(" ")).toMatch(/Backspace .*Ctrl\+A/);
    expect(read("src/skyhand/live.py").match(/.*KEY_BACKSPACE.*:$/gm)).toEqual([
      "    if all_selected and ecodes.KEY_BACKSPACE in codes:",
      "            elif codes & {ecodes.KEY_BACKSPACE, ecodes.KEY_DELETE, ecodes.KEY_KPDOT}:",
    ]);
    expect(read("web/src/components/HistoryPanel.tsx")).toContain("disabled={armed || busy}");
    expect(privacy.kept.note).toMatch(lang === "vi" ? /điều khiển đang tắt/ : /control is off/);
    expect(limits.items.flat().join(" ")).toMatch(lang === "vi" ? /tai nghe/ : /headphones/);
    expect(install.steps.flat().join(" ")).toMatch(lang === "vi" ? /toàn màn hình/ : /entire screen/);
    expect(read("README.md")).toContain("curl -X POST http://127.0.0.1:8765/api/stop");
    expect(html).toContain("curl -X POST http://127.0.0.1:8765/api/stop");
  });

  it("says when clicks are asked for, as the code does", () => {
    const { asked, open, points } = COPY[lang].safety;
    const [ask, needed, full] =
      lang === "vi" ? ["Hỏi tất cả", "Cần thiết", "Toàn quyền"] : ["Ask for everything", "When needed", "Full"];
    const only = (items: string[], name: string) => items.filter((item) => item.includes(name!));
    expect(only(asked.items, ask!)).toEqual([expect.stringContaining("Space")]);
    expect(only(open.items, needed!)).toEqual([expect.stringContaining("Space")]);
    expect(only(open.items, full!)).toEqual([expect.stringContaining("Enter")]);
    for (const name of [ask, needed, full]) expect(points.flat().join(" ")).toContain(name);
    const safety = read("src/skyhand/safety.py");
    expect(safety).toContain('DEFAULT_LEVEL = "needed"');
    expect(points.flat().join(" ")).toContain(` ${/_FULL_ACTIONS = (\d+)/.exec(safety)![1]} `);
    expect(read("src/skyhand/live.py")).toContain("_PRESSING_KEYS = {ecodes.KEY_SPACE, ecodes.KEY_COMPOSE}");
  });

  it("says that the app captures the screen without a dialog, as it does", () => {
    expect(COPY[lang].privacy.out.note).toMatch(lang === "vi" ? /không có hộp thoại/ : /no dialog/);
    expect(read("web/src/lib/session.ts")).toContain("const shared = served ? null : await this.share(run);");
    expect(read("src/skyhand/__main__.py")).toContain("lambda: Screen(socket_path(os.environ))");
  });

  it("gives each command box and copy button its own name", () => {
    const buttons = all(html, /<button\b[^>]*>(.*?)<\/button>/g).map((name) => name.replace(/<[^>]+>/g, ""));
    const boxes = all(html, /<pre\b[^>]*aria-label="([^"]+)"/g);
    expect(buttons).toHaveLength(4);
    expect(boxes).toHaveLength(4);
    expect(new Set(buttons).size).toBe(4);
    expect(new Set(boxes).size).toBe(4);
    expect(html).toContain('id="copied" role="status"');
  });

  it("says plainly what leaves the computer and what is not released", () => {
    expect(html).toContain("Google");
    expect(html).toContain(COPY[lang].install.soon);
    expect(html).not.toMatch(/releases\/(download|latest)/);
  });
});

it("says the same things in both languages", () => {
  expect(shape(COPY.en)).toEqual(shape(COPY.vi));
  expect(JSON.stringify(shape(COPY))).not.toContain("EMPTY");
});

it("marks the Vietnamese in the English text", () => {
  const { nav: _, ...copy } = COPY.en;
  const unmarked = JSON.stringify(copy).replace(/<span lang='vi'>.*?<\/span>/g, "");
  expect(unmarked).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i);
});

it("has no colours of its own", () => {
  const css = read("site/src/style.css");
  expect(css).toContain('@import "../../docs/design/tokens.css";');
  expect(css.replace(/mask-image:.*/g, "")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  const tokens = read("docs/design/tokens.css");
  const rgb = (name: string) => {
    const hex = new RegExp(`--${name}: #(\\w{6});`).exec(tokens)![1]!;
    return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(",");
  };
  expect(read("site/src/main.ts")).toContain(`["${rgb("paper")}", "${rgb("sumi")}"]`);
});

describe("the hand", () => {
  it.each([["wide", REACHING], ["tall", REACHING_TALL]] as const)("%s: each stream's lines meet at the tip", (_, hand) => {
    for (const finger of hand.fingers.keys()) {
      const middle = at(hand, finger, 0, 0.5);
      const edge = at(hand, finger, 1, 0.5);
      const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
      expect(gap(at(hand, finger, 0, 1), at(hand, finger, 1, 1))).toBeLessThan(0.001);
      expect(gap(middle, edge)).toBeGreaterThan(0.002);
    }
  });

  it("becomes one path for each finger", () => {
    const drawn = paths(REACHING, 5, 800, 600);
    expect(drawn).toHaveLength(5);
    for (const d of drawn) {
      expect(d.match(/M/g)).toHaveLength(5);
      expect(d).not.toContain("NaN");
    }
  });
});
