import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COPY, type Lang } from "../src/copy";
import { at, type Hand, paths } from "../src/hand";
import { KEYS } from "../src/keys";
import { renderPage } from "../src/page";
import { downloads, RELEASE, REPO } from "../src/release";

const repo = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const langs: Lang[] = ["en", "vi"];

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
    expect(html).toContain(lang === "en" ? 'href="./vi/"' : 'href="../"');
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
    expect(html).not.toMatch(/connect-src|\.mp3|<audio/); // the sounds come with the first key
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
    const pictures = html.match(/<img\b[^>]*webp[^>]*>/g)!;
    const decoration = pictures.filter((tag) => /img\/(hero|card)-/.test(tag));
    for (const tag of decoration) expect(tag).toContain('alt=""');
    expect(decoration).toHaveLength(4);
    for (const tag of pictures.filter((tag) => !decoration.includes(tag))) {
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
    expect(install.next.start.join(" ")).toMatch(lang === "vi" ? /toàn màn hình/ : /entire screen/);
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
    expect(boxes).toHaveLength(11); // three for each way, and the two ways to stop
    expect(new Set(boxes).size).toBe(boxes.length);
    // With the demo's three tasks and its STOP, and the keyboard to try with its sound.
    expect(buttons).toHaveLength(boxes.length + 5 + KEYS.length);
    expect(new Set(buttons).size).toBe(buttons.length);
    expect(html).toContain('id="copied" role="status"');
  });

  it("says plainly what leaves the computer", () => {
    expect(html).toContain("Google");
  });

  it("offers downloads only once there is a release", () => {
    const { install } = COPY[lang];
    const before = renderPage(lang, null);
    expect(before).toContain(install.none[0]);
    expect(before).toContain("make package CHECK_FLAGS=--without-input");
    expect(before).not.toMatch(/releases\/(download|latest)/);

    const after = renderPage(lang, "1.2.3");
    expect(after).not.toContain(install.none[0]);
    expect(after).not.toContain("make package");
    expect(after).toContain("sudo apt install ./skyhand_1.2.3_amd64.deb");
    expect(new Set(all(after, /href="([^"]+\/download\/[^"]+)"/g))).toEqual(new Set([
      `${REPO}/releases/download/v1.2.3/skyhand_1.2.3_amd64.deb`,
      `${REPO}/releases/download/v1.2.3/SHA256SUMS`,
      `${REPO}/releases/download/v1.2.3/skyhand-1.2.3.AppImage`,
    ]));
  });

  it("shows one way to install at a time, without JavaScript", () => {
    const ways = all(html, /<input type="radio" name="way" id="way-(\w+)"/g);
    expect(ways).toEqual(["deb", "appImage", "source"]);
    expect(html.match(/name="way"[^>]*checked/g)).toHaveLength(1);
    const css = read("site/src/style.css");
    for (const way of ways) {
      expect(html).toContain(`class="way way-${way}"`);
      expect(css).toContain(`.ways:has(#way-${way}:checked) .way:not(.way-${way})`);
    }
  });

  it("leads to the documentation, in its language", () => {
    expect(html.match(/href="\.\/docs\/"/g)!.length).toBeGreaterThanOrEqual(2); // the header and the footer
    expect(html).toContain('href="./docs/#trouble"');
  });
});

it("is in English by default, and in Vietnamese under /vi/", () => {
  const config = read("site/vite.config.ts");
  expect(config).toContain('["/index.html", () => renderPage("en")]');
  expect(config).toContain('["/vi/index.html", () => renderPage("vi")]');
  expect(read("web/src/playground/main.tsx")).toContain('get("lang") === "vi" ? "vi" : "en"');
});

it("says the same things in both languages", () => {
  expect(shape(COPY.en)).toEqual(shape(COPY.vi));
  expect(JSON.stringify(shape(COPY))).not.toContain("EMPTY");
});

it("uses the app's own words, and says where the key and the language are set", async () => {
  const { en } = await import("../../web/src/lib/text/en");
  const { vi } = await import("../../web/src/lib/text/vi");
  for (const [copy, text] of [[COPY.en, en], [COPY.vi, vi]] as const) {
    const { demo, install, limits, privacy, safety } = copy;
    expect(demo.moments.arm).toContain(`“${text.dock.allowControl}”`);
    expect(demo.moments.approve).toContain(`“${text.confirm.allow}”`);
    expect(demo.moments.approve).toContain(`“${text.confirm.deny}”`);
    expect(demo.moments.ended).toContain(`“${text.start}”`);
    expect(privacy.out.note).toContain(`“${text.start}”`);
    expect(safety.points[0]![1]).toContain(`“${text.confirm.phrase("").trim()}”`);
    expect(install.next.key[1]).toContain(text.settings);
    expect(install.next.start[1]).toContain(`“${text.start}”`);
    expect(install.next.start[1]).toContain(`“${text.dock.allowControl}”`);
    expect(install.next.level[1]).toContain(text.levels.needed.name);
    expect(install.next.level[1]).toContain(text.levels.ask.name);
    expect(limits.items[1]![1]).toContain(text.settings);
    expect(JSON.stringify(copy)).not.toContain(".env");
  }
});

it("gives commands that the repository has", () => {
  const { commands, deb, appImage } = downloads(RELEASE);
  const makefile = read("Makefile");
  for (const [, targets] of Object.values(commands).join("\n").matchAll(/^make ([a-z ]+)/gm)) {
    for (const target of targets!.trim().split(" ")) expect(makefile, target).toMatch(new RegExp(`^${target}:`, "m"));
  }
  expect(commands.access).toContain(read("packaging/60-skyhand-uinput.rules").trim());
  for (const line of commands.access.split("\n")) expect(read("scripts/setup.sh")).toContain(line);
  const main = read("desktop/src/main.ts");
  for (const option of ["--doctor", "--stop"]) expect(main).toContain(`process.argv.includes("${option}")`);
  const readme = [read("README.md"), read("README.vi.md")];
  for (const text of [deb, appImage, ...Object.values(commands).flatMap((command) => command.split("\n"))]) {
    if (/^make (doctor|run|setup|app|lint)|^sudo apt install wl/.test(text)) continue; // there with a comment, or in a sentence
    for (const file of readme) expect(file).toContain(text);
  }
});

it("agrees with the READMEs and the packages on whether there is a release", () => {
  const { version } = JSON.parse(read("desktop/package.json"));
  expect(downloads(null).deb).toBe(`skyhand_${version}_amd64.deb`);
  if (RELEASE) expect(RELEASE).toBe(version);
  expect(read("README.md").includes("**No release yet.**")).toBe(RELEASE === null);
  expect(read("README.vi.md").includes("**Chưa có bản phát hành.**")).toBe(RELEASE === null);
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
  for (const file of ["main.ts", "motion.ts", "demo.ts", "gl/painter.ts", "gl/hero.ts", "gl/cards.ts", "keys.ts", "glow.ts"]) {
    expect(read(`site/src/${file}`), file).not.toMatch(/#[0-9a-f]{6}\b|rgba?\(\d/i);
  }
});

describe("the hand", () => {
  const hand: Hand = {
    spread: 0.05,
    fingers: [0.7, 0.3, 0.38, 0.49, 0.62].map((y) => [[-0.05, 1.02], [0.34, 0.74], [0.62, 1.04], [0.8, y]] as const),
  };

  it("has streams whose lines meet at the tip", () => {
    for (const finger of hand.fingers.keys()) {
      const middle = at(hand, finger, 0, 0.5);
      const edge = at(hand, finger, 1, 0.5);
      const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
      expect(gap(at(hand, finger, 0, 1), at(hand, finger, 1, 1))).toBeLessThan(0.001);
      expect(gap(middle, edge)).toBeGreaterThan(0.002);
    }
  });

  it("becomes one path for each finger", () => {
    const drawn = paths(hand, 5, 800, 600);
    expect(drawn).toHaveLength(5);
    for (const d of drawn) {
      expect(d.match(/M/g)).toHaveLength(5);
      expect(d).not.toContain("NaN");
    }
  });
});
