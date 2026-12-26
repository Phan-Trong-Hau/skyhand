import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vitest";
import { htmlFiles as docsFiles } from "../docs/outputs";
import { COPY, type Lang } from "../src/copy";
import { at, type Hand, paths } from "../src/hand";
import { LEVELS } from "../../web/src/lib/level";
import { CODE } from "../../web/src/playground/session";
import { KEYS } from "../src/keys";
import type { PageName } from "../src/layout";
import { SITE } from "../src/meta";
import { MOVED, pageFiles, PAGES, REDIRECTS, renderPage, siteMap } from "../src/page";
import { downloads, RELEASE, REPO } from "../src/release";
import { licenses, lostNotices } from "../scripts/legal";
import { brokenLinks } from "../scripts/links";
import config from "../vite.config";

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

const names = Object.keys(PAGES) as PageName[];
const pages = langs.flatMap((lang) => names.map((name) => [lang, name] as const));
const fileOf = (lang: Lang, name: PageName) => `${lang === "vi" ? "vi/" : ""}${name === "home" ? "" : `${name}/`}`;

describe.each(pages)("the %s %s page", (lang, name) => {
  const html = renderPage(lang, name);
  const url = `https://site.test/${fileOf(lang, name)}`;

  it("names its language, and links to itself in the other one", () => {
    expect(html).toContain(`<html lang="${lang}">`);
    const other = lang === "en" ? "vi" : "en";
    const href = new RegExp(`<a href="([^"]+)" lang="${other}"`).exec(html)![1]!;
    expect(new URL(href, url).href).toBe(`https://site.test/${fileOf(other, name)}`);
    expect(all(html, /<a href="[^"]*" lang="(\w+)"[^>]*aria-current="true"/g)).toEqual([lang]);
  });

  it("has only separate pages in its header, and marks this one", () => {
    const header = /<header[^]*?<\/header>/.exec(html)![0];
    const own = all(header, /<a href="(\.[^"]*)"(?! lang)/g).map((href) => new URL(href, url).pathname.slice(1));
    const home = fileOf(lang, "home");
    expect(own).toEqual([home, `${home}install/`, `${home}docs/`]);
    expect(header).toContain(`href="${REPO}"`);
    expect(header.match(/aria-current="page"/g)).toHaveLength(1);
    expect(header).not.toMatch(/href="[^"]*#/);
  });

  it("links only to pages and parts that exist", () => {
    const site = new Map([...pageFiles(), ...docsFiles()]);
    for (const href of all(html, /<a href="([^"h][^"]*)"/g)) {
      const { pathname, hash } = new URL(href, url);
      if (pathname === "/licenses.txt") continue; // not a page: the build looks for it
      const target = site.get(`${pathname.slice(1)}index.html`);
      expect(target, href).toBeDefined();
      if (hash) expect(target!(), href).toContain(`id="${hash.slice(1)}"`);
    }
  });

  it("links to the licences in its footer", () => {
    const footer = /<footer[^]*?<\/footer>/.exec(html)![0];
    const hrefs = all(footer, /<a href="([^"]+)"/g).map((href) => new URL(href, url).href);
    expect(hrefs).toContain("https://site.test/licenses.txt");
  });

  it("has a title and a description of its own", () => {
    const own = COPY[lang].pages[name];
    expect(html).toContain(`<title>${own.title}</title>`);
    expect(html).toContain(`<meta name="description" content="${own.description}" />`);
    for (const key of ["title", "description"] as const) {
      expect(new Set(names.map((page) => COPY[lang].pages[page][key])).size).toBe(names.length);
    }
  });

  it("loads nothing from another host and allows nothing to", () => {
    const loaded = [
      ...all(html, /<(?:img|script|source)\b[^>]*\bsrc(?:set)?="([^"]+)"/g),
      ...all(html, /<link\b[^>]*\bhref="([^"]+)"/g),
    ];
    expect(loaded.length).toBeGreaterThan(3);
    for (const file of loaded) expect(file).not.toMatch(/^(\w+:)?\/\//);
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/connect-src|\.mp3|<audio/); // the sounds come with the first key
    expect(html).not.toMatch(/\sstyle="|<style|\son\w+="/); // the CSP would block them
  });

  it("links out only to the repository and the API key page", () => {
    const out = new Set(all(html, /href="(https?:[^"]+)"/g));
    const files = Object.values(downloads(RELEASE).links ?? {});
    const install = name === "install" ? ["https://aistudio.google.com/apikey", `${REPO}/releases`, ...files] : [];
    expect([...out].sort()).toEqual([REPO, `${REPO}/issues`, ...install].sort());
  });

  it("has unique ids and headings in order", () => {
    const ids = all(html, /\sid="([^"]+)"/g);
    expect(new Set(ids).size).toBe(ids.length);
    const levels = all(html, /<h([1-6])\b/g).map(Number);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.reduce((above, level) => {
      expect(level).toBeLessThanOrEqual(above + 1);
      return level;
    }, 0);
  });

  it("describes every screenshot", () => {
    const pictures = html.match(/<img\b[^>]*webp[^>]*>/g) ?? [];
    const decoration = pictures.filter((tag) => /img\/(hero|card)-/.test(tag));
    for (const tag of decoration) expect(tag).toContain('alt=""');
    for (const tag of pictures.filter((tag) => !decoration.includes(tag))) {
      expect(tag).toMatch(/alt="[^"]{30,}"/);
      expect(tag).toMatch(/width="\d+" height="\d+"/);
    }
  });

  it("shows the app in its own language", () => {
    const shots = all(html, /\/src\/img\/((?:session|approve|history)[\w-]*)\.webp/g);
    expect(shots).toHaveLength(name === "home" ? 7 : 0);
    for (const file of shots) {
      expect(file).toMatch(new RegExp(`-${lang}-(light|dark)$`));
      expect(existsSync(join(repo, `site/src/img/${file}.webp`)), file).toBe(true);
    }
  });

  it("gives each button its own name", () => {
    const main = /<main[^]*<\/main>/.exec(html)![0];
    const buttons = all(main, /<button\b[^>]*>(.*?)<\/button>/g).map((text) => text.replace(/<[^>]+>/g, ""));
    // The demo's play button, speaker, spoken answer and STOP; the keyboard to try with its sound; the commands.
    const expected: Partial<Record<PageName, number>> = { home: 4 + 1 + KEYS.length, install: 11 };
    expect(buttons).toHaveLength(expected[name] ?? 0);
    expect(new Set(buttons).size).toBe(buttons.length);
  });

  it("has no footnote about who made it", () => {
    expect(html).not.toMatch(/independent project|trademark|dự án độc lập|nhãn hiệu/i);
  });
});

describe.each(langs)("in %s", (lang) => {
  it("has every part on the first page, and leads old addresses there", () => {
    const html = renderPage(lang);
    const ids = all(html, /<section id="([^"]+)"/g);
    expect(ids).toEqual(["story", "demo", "what", "more", "safety", "levels", "privacy", "limits"]);
    for (const id of ["cards", "states"]) expect(html).toContain(`id="${id}"`); // old anchors
    expect(MOVED).toEqual({ install: "install/" });
    const home = `https://site.test/${fileOf(lang, "home")}`;
    for (const [path, id] of Object.entries(REDIRECTS)) {
      const page = pageFiles().get(`${fileOf(lang, "home")}${path}/index.html`)!();
      const target = /http-equiv="refresh" content="0; url=([^"]+)"/.exec(page)![1]!;
      expect(new URL(target, `${home}${path}/`).href).toBe(`${home}#${id}`);
      expect(html).toContain(`id="${id}"`);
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

  it("is honest about what is not locked", () => {
    const { safety, install, limits } = COPY[lang];
    // Backspace needs approval in one case only; if that changes, so must the page.
    expect(safety.open.items.join(" ")).toMatch(/Backspace.*Ctrl\+A/);
    expect(read("src/skyhand/live.py").match(/.*KEY_BACKSPACE.*:$/gm)).toEqual([
      "    if all_selected and ecodes.KEY_BACKSPACE in codes:",
    ]);
    expect(limits.items.flat().join(" ")).toMatch(lang === "vi" ? /tai nghe/ : /headphones/);
    expect(install.next.start.join(" ")).toMatch(lang === "vi" ? /toàn màn hình/ : /entire screen/);
    expect(read("README.md")).toContain("curl -X POST http://127.0.0.1:8765/api/stop");
    expect(renderPage(lang, "install")).toContain("curl -X POST http://127.0.0.1:8765/api/stop");
  });

  it("says when clicks are asked for, as the code does", () => {
    const { levels, open, points, text } = COPY[lang].safety;
    const [ask, needed, full] = levels.items;
    expect(ask![1]).toMatch(lang === "vi" ? /cú bấm chuột/ : /each click/);
    expect(needed![1]).toMatch(lang === "vi" ? /mặc định\. Tự bấm chuột.*Enter, Delete/ : /default\. Clicks by itself.*Enter, Delete/);
    expect(full![1]).toMatch(lang === "vi" ? /xoá, gửi và thanh toán/ : /delete, send or pay/);
    expect(open.title).toContain(needed![0]);
    expect(open.items.join(" ")).toContain("Space");
    expect(text).toMatch(lang === "vi" ? /chuột và bàn phím thật/ : /real mouse and keyboard/);
    const safety = read("src/skyhand/safety.py");
    expect(safety).toContain('DEFAULT_LEVEL = "needed"');
    expect(points.flat().join(" ")).toContain(` ${/_FULL_ACTIONS = (\d+)/.exec(safety)![1]} `);
    expect(read("src/skyhand/live.py")).toContain("_PRESSING_KEYS = {ecodes.KEY_SPACE, ecodes.KEY_COMPOSE}");
  });

  it("says plainly what leaves the computer, on the first page too", () => {
    const { privacy } = COPY[lang];
    expect(renderPage(lang)).toContain("Google");
    expect(privacy.title).toContain("Google");
    expect(privacy.out.note).toMatch(lang === "vi" ? /không có hộp thoại/ : /no dialog/);
    expect(read("web/src/lib/session.ts")).toContain("const shared = served ? null : await this.share(run);");
    expect(read("src/skyhand/__main__.py")).toContain("lambda: Screen(socket_path(os.environ))");
  });

  it("gives each command box its own name", () => {
    const html = renderPage(lang, "install");
    const boxes = all(html, /<pre\b[^>]*aria-label="([^"]+)"/g);
    expect(boxes).toHaveLength(11); // three for each way, and the two ways to stop
    expect(new Set(boxes).size).toBe(boxes.length);
    expect(html).toContain('id="copied" role="status"');
  });

  it("offers downloads only once there is a release", () => {
    const { install } = COPY[lang];
    const before = renderPage(lang, "install", null);
    expect(before).toContain(install.none[0]);
    expect(before).toContain("make package CHECK_FLAGS=--without-input");
    expect(before).not.toMatch(/releases\/(download|latest)/);

    const after = renderPage(lang, "install", "1.2.3");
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
    const html = renderPage(lang, "install");
    const ways = all(html, /<input type="radio" name="way" id="way-(\w+)"/g);
    expect(ways).toEqual(["deb", "appImage", "source"]);
    expect(html.match(/name="way"[^>]*checked/g)).toHaveLength(1);
    const css = read("site/src/css/install.css");
    for (const way of ways) {
      expect(html).toContain(`class="way way-${way}"`);
      expect(css).toContain(`.ways:has(#way-${way}:checked) .way:not(.way-${way})`);
    }
  });
});

it("is in English by default, and in Vietnamese under /vi/", () => {
  expect(pageFiles().get("index.html")!()).toContain('<html lang="en">');
  expect(pageFiles().get("vi/index.html")!()).toContain('<html lang="vi">');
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
    expect(demo.say).toBe(text.confirm.say(text.confirm.phrase(CODE)));
    expect(demo.moments.ended).toContain(`“${text.start}”`);
    expect(privacy.out.note).toContain(`“${text.start}”`);
    expect(safety.levels.items.map(([level]) => level)).toEqual(LEVELS.map((id) => text.levels[id].name));
    expect(safety.points[0]![1]).toContain(`“${text.confirm.phrase("").trim()}”`);
    expect(install.next.key[1]).toContain(text.settings);
    expect(install.next.start[1]).toContain(`“${text.start}”`);
    expect(install.next.start[1]).toContain(`“${text.dock.allowControl}”`);
    expect(install.next.level[1]).toContain(text.levels.needed.name);
    expect(install.next.level[1]).toContain(text.levels.ask.name);
    expect(limits.items.flat().join(" ")).toContain(text.settings);
    expect(JSON.stringify(copy)).not.toContain(".env");
  }
});

it.each(pages)("names itself Skyhand on the %s %s page", (lang, name) => {
  const html = renderPage(lang, name);
  expect(all(html, /<title>([^<]*)</g)[0]).toContain("Skyhand");
  expect(html).toContain("<span data-wordmark>Skyhand</span>");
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
  const files = readdirSync(join(repo, "site/src"), { recursive: true, encoding: "utf8" });
  expect(read("site/src/style.css")).toContain('@import "../../docs/design/tokens.css";');
  for (const file of files.filter((file) => file.endsWith(".css"))) {
    expect(read(`site/src/${file}`).replace(/mask-image:.*/g, ""), file).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  }
  for (const file of files.filter((file) => file.endsWith(".ts"))) {
    expect(read(`site/src/${file}`), file).not.toMatch(/#[0-9a-f]{6}\b|rgba?\(\d/i);
  }
});

const site = new Map([...pageFiles(), ...docsFiles()]);
const isPage = (html: string) => !html.includes('content="noindex"');

it("tells those who show a link where each page is, with a picture", () => {
  for (const [file, render] of site) {
    const html = render();
    if (!isPage(html)) continue;
    const lang = file.startsWith("vi/") ? "vi" : "en";
    const property = (name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`).exec(html)?.[1];
    expect(property("og:url"), file).toBe(`${SITE}${file.replace(/index\.html$/, "")}`);
    expect(property("og:image"), file).toBe(`${SITE}card-${lang}.jpg`);
    expect(property("og:title"), file).toBe(/<title>([^<]+)</.exec(html)![1]);
    expect(property("twitter:card"), file).toBe("summary_large_image");
  }
  for (const lang of langs) expect(existsSync(join(repo, `site/public/card-${lang}.jpg`))).toBe(true);
});

it("lists every page in the sitemap, and nothing else", () => {
  const listed = all(siteMap(), /<loc>([^<]+)</g).map((url) => `${url.slice(SITE.length)}index.html`);
  expect(listed.sort()).toEqual([...site].filter(([, render]) => isPage(render())).map(([file]) => file).sort());
});

it("has a page for addresses that are not there, whose links work in any folder", () => {
  const html = site.get("404.html")!();
  const base = new URL(/<base href="([^"]+)"/.exec(html)![1]!, "https://site.test/skyhand/no/such/page");
  expect(all(html, /<a href="([^"]+)"/g).map((href) => new URL(href, base).pathname)).toEqual(["", "vi/"].map((path) => new URL(SITE).pathname + path));
});

it("says that it is an alpha, and for which system", () => {
  for (const lang of langs) {
    expect(renderPage(lang)).toMatch(/<span class="mark">Alpha<\/span>Pop!_OS COSMIC, /);
    expect(site.get(`${fileOf(lang, "home")}docs/index.html`)!()).toContain('<span class="mark">Alpha</span>');
  }
});

it("is deployed only by hand, from main", () => {
  const workflow = read(".github/workflows/site.yml");
  expect(/^on:\n((?: .*\n)+)/m.exec(workflow)![1]).toBe("  workflow_dispatch:\n");
  expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
});

it("publishes the licences of what it is made of", () => {
  const text = licenses();
  for (const part of ["https://gsap.com/standard-license", "\n@fontsource-variable/inter ", "\nlucide ", "\nreact ", "\ntailwindcss ", "SIL OPEN FONT LICENSE", "Permission is hereby granted"]) {
    expect(text).toContain(part);
  }
});

it("keeps GSAP's copyright notices in the scripts, or the build fails", async () => {
  const js = async (output?: Rolldown.OutputOptions) => {
    const input = join(repo, "site/src/motion.ts");
    const built = await build({ configFile: false, logLevel: "silent", build: { write: false, rollupOptions: { input, output } } });
    return (built as Rolldown.RolldownOutput).output.map((file) => (file.type === "chunk" ? file.code : "")).join("\n");
  };
  expect(lostNotices(await js(config.build!.rollupOptions!.output as Rolldown.OutputOptions))).toEqual([]);
  expect(lostNotices(await js())).toHaveLength(4);
});

it("finds broken links in a built site, which the build then refuses", () => {
  const dist = mkdtempSync(join(tmpdir(), "skyhand-links-"));
  const files = {
    "index.html": '<a href="./docs/#here"></a><a href="docs/#gone"></a><a href="/docs/"></a><a href="https://example.com/x"></a><img src="./a.png">',
    "docs/index.html": '<h2 id="here"></h2><a href="../"></a><a href="../none/"></a>',
    "404.html": '<base href="/skyhand/"><a href="./docs/"></a>',
    "a.css": 'a { background: url("./b.png") }',
  };
  try {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dist, file)), { recursive: true });
      writeFileSync(join(dist, file), text);
    }
    expect(brokenLinks(dist).sort()).toEqual([
      "a.css: ./b.png", "docs/index.html: ../none/", "index.html: ./a.png", "index.html: /docs/", "index.html: docs/#gone has no such part",
    ]);
  } finally {
    rmSync(dist, { recursive: true });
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
