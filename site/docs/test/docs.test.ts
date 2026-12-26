import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEXT } from "../../../desktop/src/text";
import { en } from "../../../web/src/lib/text/en";
import { vi } from "../../../web/src/lib/text/vi";
import type { Lang } from "../../src/copy";
import { RELEASE, REPO } from "../../src/release";
import { fill, markdown, plain } from "../markdown";
import { htmlFiles, llmsFull, llmsIndex, searchIndex, textFiles } from "../outputs";
import { parse, pathOf, readPages, wayTo } from "../pages";
import { renderDocs } from "../render";
import { fold, search } from "../search";
import { WORDS } from "../words";

const repo = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const langs: Lang[] = ["en", "vi"];
const app = { en, vi };
const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]!);
const names = readPages("en").map(({ name }) => name);
const top = (lang: Lang) => (lang === "vi" ? "vi/" : "");

const html = new Map([...htmlFiles()].map(([path, render]) => [path.replace(/index\.html$/, ""), render()]));
const text = new Map([...textFiles()].map(([path, render]) => [path, render()]));

describe.each(langs.flatMap((lang) => names.map((name) => [lang, name] as const)))("the %s page %s", (lang, name) => {
  const path = `${top(lang)}${pathOf(name)}`;
  const base = new URL(`https://site.test/${path}`);
  const page = readPages(lang).find((one) => one.name === name)!;
  const source = html.get(path)!;

  it("has its own title and description", () => {
    expect(source).toContain(`<html lang="${lang}">`);
    expect(source).toContain(`<title>${page.title} · ${WORDS[lang].site}</title>`);
    expect(source).toContain(`<meta name="description" content="${page.description}" />`);
    expect(page.description.length).toBeLessThan(160);
  });

  it("has only links that lead somewhere", () => {
    for (const href of all(source, /<a\b[^>]*\shref="([^"]+)"/g)) {
      const url = new URL(href, base);
      if (url.host !== base.host) {
        expect(href).toMatch(/^https:\/\/(github\.com\/Phan-Trong-Hau\/skyhand|aistudio\.google\.com\/apikey|docs\.astral\.sh\/uv\/|nodejs\.org\/)/);
        const file = href.split(`${REPO}/blob/main/`)[1];
        if (file) expect(read(file).length).toBeGreaterThan(0);
        continue;
      }
      const to = url.pathname.slice(1);
      if (["", "vi/"].includes(to)) continue; // the landing page
      const target = html.get(to) ?? text.get(to);
      expect(target, href).toBeDefined();
      if (url.hash) expect(target, href).toContain(`id="${url.hash.slice(1)}"`);
    }
  });

  it("is published as Markdown beside it, and says so", () => {
    const [href] = all(source, /<link rel="alternate" type="text\/markdown" href="([^"]+)"/g);
    const to = new URL(href!, base).pathname.slice(1);
    expect(to).toBe(`${top(lang)}docs/${name}.md`);
    expect(source).toContain(`<a href="${href}" type="text/markdown">${WORDS[lang].markdown}</a>`);
    const raw = text.get(to)!;
    expect(raw.startsWith(`# ${page.title}\n\n> ${page.description}\n\n`)).toBe(true);
    expect(raw).not.toMatch(/\{\{|\{#|<span|^---$|\.\.\/\.\.\//m);
    // Every heading and every line of code is in both.
    const plainText = (part: string) => part.replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    for (const title of all(source, /<h2 id="(?!pages)[^"]+"><a[^>]*>(.*?)<\/a>/g)) expect(raw).toContain(`\n## ${plainText(title)}\n`);
    for (const code of all(source, /<pre[^>]*><code[^>]*>(.*?)<\/code>/gs)) expect(raw).toContain(plainText(code));
    for (const link of all(raw, /\]\(([\w-]+\.md)/g)) expect(text.has(`${top(lang)}docs/${link}`), link).toBe(true);
  });

  it("is marked in the sidebar, and links to its other language and its neighbours", () => {
    const sidebar = /class="sidebar">(.*?)<\/nav>/s.exec(source)![1]!;
    expect(all(sidebar, /<a href="[^"]*" aria-current="page">([^<]+)/g)).toEqual([page.title]);
    expect(all(sidebar, /<a href="(\.[^"]+)"/g)).toHaveLength(names.length);
    const other = all(source, /<a href="([^"]+)" lang="\w+"/g).find((href) => href !== "./")!;
    expect(new URL(other, base).pathname.slice(1)).toBe(`${lang === "vi" ? "" : "vi/"}${pathOf(name)}`);
    const at = names.indexOf(name);
    expect(all(source, /<a href="([^"]+)" rel="prev"/g)).toEqual(at ? [wayTo(name, names[at - 1]!)] : []);
    expect(all(source, /<a href="([^"]+)" rel="next"/g)).toEqual(at < names.length - 1 ? [wayTo(name, names[at + 1]!)] : []);
  });

  it("has unique ids, headings in order, and nothing that the page's policy forbids", () => {
    const ids = all(source, /\sid="([^"]+)"/g);
    expect(new Set(ids).size).toBe(ids.length);
    const levels = all(source, /<h([1-6])\b/g).map(Number);
    expect(levels[0]).toBe(1);
    expect(levels.slice(1).every((level) => level === 2)).toBe(true);
    expect(source).not.toMatch(/\sstyle="|<style|\son\w+="|\{\{|\{#/);
    expect(source).toContain("default-src 'none'");
    const boxes = all(source, /<pre\b[^>]*aria-label="([^"]+)"/g);
    expect(new Set(boxes).size).toBe(boxes.length);
  });

  it("needs no script to read or to go on", () => {
    // What only a script can do is hidden until there is one; the menu is a popover, which needs none.
    for (const tag of source.match(/<(button|select|search)\b[^>]*>/g)!) expect(tag).toMatch(/\shidden|popovertarget="menu"/);
    expect(source).toContain('<nav id="menu" popover');
  });

  it("looks like documentation, not like the landing page", () => {
    expect(source).not.toMatch(/src\/style\.css|data-wordmark|class="[^"]*(glass|reveal|scene)/);
  });
});

/** The structure of a page, without its words. */
const shape = (lang: Lang, name: string, release: string | null) => {
  const { group, order, was, body } = readPages(lang).find((page) => page.name === name)!;
  const tags = markdown(body, name, lang, release).html.match(/<(?!\/|span|strong|code)[a-z]\w*|\s(?:id|href)="[^"]*"|<code[^>]*>[^<]*(?=<\/code><\/pre>)/g);
  return { group, order, was, tags };
};

it("has the same pages in both languages, with the same structure, links and code", () => {
  expect(readPages("vi").map(({ name }) => name)).toEqual(names);
  for (const name of names) for (const release of [null, "1.2.3"]) {
    expect(shape("vi", name, release), name).toEqual(shape("en", name, release));
  }
});

it("marks the Vietnamese in the English text", () => {
  for (const { name, title, description, body } of readPages("en")) {
    const unmarked = `${title}${description}${body}`.replace(/<span lang='vi'>.*?<\/span>/g, "");
    expect(unmarked, name).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i);
  }
});

/** The anchors of the documentation when it was one page, at c2c5d0c. */
const OLD = `start requirements install deb appimage source doctor update uninstall key model levels asked talk typing language
  clipboard approve voice button stop limit sessions history privacy sent watching kept trouble faq faq-cost faq-systems
  faq-local faq-wrong faq-google develop`.split(/\s+/);

it.each(langs)("leads the old anchors of the %s page to their new places", (lang) => {
  const index = renderDocs(lang, "index");
  const moved = JSON.parse(/data-moved="([^"]+)"/.exec(index)![1]!.replaceAll("&quot;", '"'));
  for (const id of OLD) {
    if (["start", "requirements"].includes(id)) {
      expect(index).toContain(`id="${id}"`); // still here
      expect(moved[id]).toBeUndefined();
      continue;
    }
    const url = new URL(moved[id], `https://site.test/${top(lang)}docs/`);
    const target = html.get(url.pathname.slice(1));
    expect(target, id).toBeDefined();
    if (url.hash) expect(target).toContain(`id="${url.hash.slice(1)}"`);
  }
  for (const { was } of readPages(lang)) if (was[0]) expect(index).toContain(`id="${was[0]}"`); // without JavaScript
  expect(renderDocs(lang, "install")).not.toContain("data-moved");
});

describe("for agents", () => {
  it("lists every page in llms.txt, with links that lead to Markdown", () => {
    const index = llmsIndex();
    expect(index).toMatch(/^# Skyhand\n\n> /);
    const links = all(index, /^- \[[^\]]+\]\(([^)]+)\): .+$/gm);
    expect(links).toHaveLength(2 * names.length);
    for (const link of links) expect(text.has(link), link).toBe(true);
    for (const name of names) expect(links).toContain(`docs/${name}.md`);
    expect(index).toContain("(llms-full.txt)");
    expect(text.get("llms.txt")).toBe(index);
  });

  it("has all of the English pages in llms-full.txt", () => {
    const full = llmsFull();
    for (const page of readPages("en")) expect(full).toContain(plain(page, "en", RELEASE));
    expect(text.get("llms-full.txt")).toBe(full);
  });
});

describe("the search", () => {
  it.each(langs)("has an entry for every part of the %s pages, which leads there", (lang) => {
    const entries = searchIndex(lang);
    expect(entries.length).toBeGreaterThan(names.length * 2);
    for (const { url, text } of entries) {
      const to = new URL(url, `https://site.test/${top(lang)}docs/`);
      const target = html.get(to.pathname.slice(1));
      expect(target, url).toBeDefined();
      if (to.hash) expect(target, url).toContain(`id="${to.hash.slice(1)}"`);
      expect(text).not.toMatch(/<\/?\w+>|&\w+;|\{\{/);
    }
    expect(JSON.parse(text.get(`${top(lang)}docs/search.json`)!)).toEqual(entries);
  });

  it("finds words without case and accents, titles first", () => {
    expect(fold("Đã XOÁ")).toBe("da xoa");
    expect(search(searchIndex("vi"), "khoa api")[0]!.url).toBe("./api-key/");
    expect(search(searchIndex("en"), "uninstall")[0]!.url).toBe("./update/#uninstall");
    expect(search(searchIndex("en"), "GEMINI_MODEL")[0]!.url).toContain("configuration/#environment");
    expect(search(searchIndex("en"), "  ")).toEqual([]);
    expect(search(searchIndex("en"), "stop zebra")).toEqual([]);
  });
});

describe("the Markdown", () => {
  const render = (text: string) => markdown(text, "install", "en", null).html;

  it("refuses what would break a page", () => {
    expect(() => render("## No anchor")).toThrow("heading");
    expect(() => render("# Title {#title}")).toThrow("heading");
    expect(() => render("```sh\nls\n```")).toThrow("a name");
    expect(() => render("{{nothing}}")).toThrow("{{nothing}}");
    expect(() => parse("x", "text")).toThrow("no head");
    expect(() => parse("x", "---\ntitle: X\ndescription: Y\ngroup: none\norder: 1\n---\n")).toThrow("group");
  });

  it("escapes code and leads links to pages and files", () => {
    expect(render("```sh Name\na && b <c>\n```")).toContain("a &amp;&amp; b &lt;c&gt;");
    expect(render("[a](stop.md#limit) [b](index.md) [c](../../../AGENTS.md) [d](#deb)").match(/href="[^"]+"/g)).toEqual([
      'href="../stop/#limit"', 'href="../"', `href="${REPO}/blob/main/AGENTS.md"`, 'href="#deb"',
    ]);
  });

  it("keeps the part that fits the release", () => {
    const text = "{{#unreleased}}\nbuild\n{{/unreleased}}\n{{#released}}\nload\n{{/released}}\nend\n";
    expect(fill(text, null)).toBe("build\nend\n");
    expect(fill(text, "1.2.3")).toBe("load\nend\n");
  });
});

describe.each(langs)("the reference in %s agrees with the code", (lang) => {
  const body = (name: string) => readPages(lang).find((page) => page.name === name)!.body;
  const same = (documented: string[], real: string[]) => expect([...new Set(documented)].sort()).toEqual([...new Set(real)].sort());

  it("lists every endpoint", () => {
    const server = read("src/skyhand/server.py");
    same(
      all(body("api"), /^\| `((?:GET|POST|PUT|DELETE) \S+)`/gm),
      [...server.matchAll(/@app\.(get|post|put|delete)\("(\/[^"]+)"/g)].map(([, method, path]) => `${method!.toUpperCase()} ${path!.replace("{name}", "{id}")}`),
    );
    // Those that check no token.
    same(all(body("api"), /^\| `\w+ (\S+)` \| (?:no|không) \|/gm), ["/healthz", "/api/stop"]);
  });

  it("lists every message", () => {
    const protocol = read("web/src/lib/protocol.ts");
    const [server, client] = [/type ServerEvent =(.*?);\n\n/s, /type ClientMessage =(.*?);\n\n/s].map((part) => all(part.exec(protocol)![1]!, /type: "(\w+)"/g));
    const [fromPage, fromServer] = body("websocket").split("{#server}");
    same(all(fromPage!, /"type": "(\w+)"/g), client!);
    same([...fromServer!.split("{#close}")[0]!.matchAll(/^\| ([^|]+) \|/gm)].flatMap(([, cell]) => all(cell!, /`(\w+)`/g)), server!);
    const source = read("src/skyhand/server.py");
    const codes = /_POLICY_VIOLATION, _TOO_BIG, _INTERNAL_ERROR, _TRY_LATER = ([\d, ]+)/.exec(source)![1]!.split(", ");
    same(all(body("websocket").split("{#close}")[1]!, /^\| (\d+) \|/gm), codes);
  });

  it("lists every tool, variable, make target and server file", () => {
    same(all(body("architecture").split("{#tools}")[1]!, /^\| `(\w+)`/gm), all(read("src/skyhand/tools.py"), /_declare\(\s*"(\w+)"/g));
    const code = ["config.py", "__main__.py"].map((file) => read(`src/skyhand/${file}`)).join("\n");
    for (const name of all(body("configuration").split("{#files}")[0]!, /^\| `(\w+)`/gm)) expect(code, name).toContain(`"${name}"`);
    same(all(body("commands"), /^\| `make ([\w-]+)`/gm), /^\.PHONY: (.*)$/m.exec(read("Makefile"))![1]!.split(" "));
    for (const file of all(body("project-layout").split("{#server-files}")[1]!, /`(\w+\.py)`/g)) expect(read(`src/skyhand/${file}`).length).toBeGreaterThan(0);
    for (const file of all(body("commands"), /`(scripts\/\w+\.py)/g)) expect(read(file).length).toBeGreaterThan(0);
  });

  it("keeps the port and the sizes", () => {
    expect(read("src/skyhand/config.py")).toContain("port: int = 8765");
    expect(read("src/skyhand/server.py")).toContain("MAX_MESSAGE = 1 << 20");
    expect(read("src/skyhand/server.py")).toContain("_MAX_AUDIO = 32_000");
    expect(read("src/skyhand/frames.py")).toContain("WIDTH, HEIGHT = 384, 216");
    expect(read("src/skyhand/live.py")).toContain("_BACKOFF = (1, 2, 4, 8)");
    expect(body("websocket")).toContain("384×216");
  });
});

describe.each(langs)("the claims in %s", (lang) => {
  const words = (name: string) => {
    const { title, body } = readPages(lang).find((page) => page.name === name)!;
    return `${title}\n${body}`;
  };

  it("offers downloads only once there is a release", () => {
    expect(renderDocs(lang, "install", null)).toContain("make package CHECK_FLAGS=--without-input");
    const after = renderDocs(lang, "install", "1.2.3");
    expect(after).not.toContain("make package CHECK_FLAGS=--without-input\ncd");
    expect(after).toContain("sha256sum --check --ignore-missing SHA256SUMS");
    expect(after).toContain("./skyhand_1.2.3_amd64.deb");
    expect(after).toContain(`href="${REPO}/releases"`);
  });

  it("uses the app's own words", () => {
    const { start, settings, history, dock, bar, confirm, levels, key, stage } = app[lang];
    for (const word of [start, settings, dock.allowControl, levels.ask.name]) expect(words("index")).toContain(word);
    for (const word of [settings, key.save]) expect(words("api-key")).toContain(word);
    for (const level of [levels.ask, levels.needed, levels.full]) expect(words("permissions")).toContain(level.name);
    expect(words("voice")).toContain(dock.typeOnly);
    for (const word of [confirm.phrase("7"), confirm.allow, confirm.deny]) {
      expect(words("approval")).toContain(word);
    }
    for (const word of [bar.reconnecting, dock.allowControl, TEXT[lang].stopControl]) expect(words("stop")).toContain(word);
    for (const word of [history, dock.end, TEXT[lang].quit]) expect(words("sessions")).toContain(word);
    for (const word of [bar.watching, stage.stopSharing]) expect(words("privacy")).toContain(word);
    expect(words("troubleshooting")).toContain(TEXT[lang].retry);
    expect(words("troubleshooting")).toContain(TEXT[lang].portBusy(8765).split(",")[0]);
    expect(words("troubleshooting")).toContain(TEXT[lang].setup.replace(/\.$/, ""));
  });

  it("keeps the numbers and the defaults of the code", () => {
    const find = (path: string, pattern: RegExp) => pattern.exec(read(path))![1]!;
    const live = "src/skyhand/live.py";
    const has = (id: string, value: string) => expect(words(id)).toMatch(new RegExp(`(?<![\\d.,])${value}(?![\\d])`));
    has("approval", find(live, /_CONFIRM_TIMEOUT = (\d+)/));
    has("approval", find(live, /_BUTTON_DELAY = (\d+)/));
    has("approval", find(live, /_MAX_WRONG_CODES = (\d+)/));
    has("approval", find(live, /_PHRASE_GAP = ([\d.]+)/).replace(".", lang === "vi" ? "," : "\\."));
    has("stop", find("src/skyhand/safety.py", /max_actions: int = (\d+)/));
    has("stop", find("src/skyhand/safety.py", /_FULL_ACTIONS = (\d+)/));
    has("sessions", find("src/skyhand/config.py", /DEFAULT_IDLE = (\d+)/));
    for (const minutes of find("src/skyhand/config.py", /IDLE_MINUTES = \(([\d, ]+), 0\)/).split(", ")) has("sessions", minutes);
    has("voice", find(live, /_TYPING_BLOCK = (\d+)/));
    has("sessions", find("src/skyhand/history.py", /limit: int = (\d+)/));
    for (const page of ["sessions", "privacy"]) has(page, find("src/skyhand/history.py", /TRACE_DAYS = (\d+)/));
    has("voice", Number(find("web/src/lib/protocol.ts", /MAX_TEXT = (\d+)/)).toLocaleString(lang).replace(".", "\\."));
    expect(words("configuration")).toContain(find("src/skyhand/config.py", /model: str = "([\w-]+)"/));
    // The keys that go with Ctrl unasked.
    const plain = /_PLAIN_CTRL_KEYS = \{(.*?)\}/s.exec(read(live))![1]!;
    expect(all(plain, /KEY_(\w+)/g).sort()).toEqual(["A", "C", "F", "L", "T", "TAB", "Y", "Z"]);
    expect(words("permissions")).toMatch(/A, C, F, L, T, Y, Z(,| or) Tab/);
  });
});

// Commands, packages and paths keep "skyhand"; so does whatever is in `code`.
const COMMAND = /(?:--user (?:stop|enable --now|disable --now)|apt remove|cd|-u|uv run) skyhand/g;
const LOWER = /.*(?<![\w/.\-@])skyhand(?![\w/\-]|\.\w).*/g;
const misnamed = (source: string) => source.replace(/^ *```.*?^ *```/gms, "").replace(/`[^`\n]*`/g, "").replace(COMMAND, "").match(LOWER) ?? [];

it("writes the name with a capital wherever people read it", () => {
  expect(misnamed("Open skyhand.")).toHaveLength(1);
  expect(misnamed("Run `skyhand --stop`, or see ~/.config/skyhand and skyhand-0.1.0.AppImage")).toEqual([]);
  const files = ["README.md", "README.vi.md", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "web/index.html", "site/demo/index.html"];
  const texts = ["web/src/lib/text/en.ts", "web/src/lib/text/vi.ts", "web/src/demo-text.ts", "desktop/src/text.ts", "site/src/copy.ts", "site/docs/words.ts"];
  for (const file of [...files, ...texts]) expect(misnamed(read(file)), file).toEqual([]);
  // The search index has the same words, without the marks of `code`.
  for (const [path, source] of text) if (!path.endsWith(".json")) expect(misnamed(source), path).toEqual([]);
  for (const [path, source] of html) expect(all(source, />([^<]*)<\/a>/g).filter((label) => label === "skyhand"), path).toEqual([]);
  expect(read("desktop/electron-builder.yml")).toMatch(/^ {6}Name: Skyhand\b/m);
});
