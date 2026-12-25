import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Lang } from "../src/copy";
import { renderDocs } from "../src/docs";
import { type Block, DOCS } from "../src/docs-copy";
import { renderPage } from "../src/page";
import { REPO } from "../src/release";
import { TEXT } from "../../desktop/src/text";
import { en } from "../../web/src/lib/text/en";
import { vi } from "../../web/src/lib/text/vi";

const repo = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const langs: Lang[] = ["en", "vi"];
const app = { en, vi };
const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]!);

describe.each(langs)("the %s documentation", (lang) => {
  const html = renderDocs(lang, null);
  const words = (id: string) => JSON.stringify(DOCS[lang](false).sections.find((section) => section.id === id));

  it("names its language and links to the other one, and to the landing page", () => {
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html).toContain(lang === "en" ? 'href="../vi/docs/"' : 'href="../../docs/"');
    expect(html).toContain('<a href="../" class="mr-2');
    // What the header points at is on the landing page.
    const page = renderPage(lang);
    const anchors = all(html, /href="\.\.\/#([^"]+)"/g);
    expect(anchors.length).toBeGreaterThan(4);
    for (const id of anchors) expect(page).toContain(`id="${id}"`);
  });

  it("has unique ids, working anchors, and headings in order", () => {
    const ids = all(html, /\sid="([^"]+)"/g);
    expect(new Set(ids).size).toBe(ids.length);
    for (const anchor of all(html, /href="#([^"]+)"/g)) expect(ids).toContain(anchor);
    const levels = all(html, /<h([1-6])\b/g).map(Number);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.reduce((above, level) => (expect(level).toBeLessThanOrEqual(above + 1), level), 0);
  });

  it("holds every anchor that the landing page points at", () => {
    const anchors = all(renderPage(lang), /href="\.\/docs\/#([^"]+)"/g);
    expect(anchors.length).toBeGreaterThan(3);
    for (const id of anchors) expect(html).toContain(`id="${id}"`);
  });

  it("lists every section in its contents", () => {
    const contents = /<nav[^>]*class="toc">(.*?)<\/nav>/s.exec(html)![1]!;
    expect(all(contents, /href="#([^"]+)"/g)).toEqual(all(html, /<section id="([^"]+)"/g));
  });

  it("needs nothing that the page's policy forbids, and links only to known sites", () => {
    expect(html).not.toMatch(/\sstyle="|<style|\son\w+="/);
    expect(html).toContain("default-src 'none'");
    for (const url of all(html, /href="(https?:[^"]+)"/g)) {
      expect(url).toMatch(/^https:\/\/(github\.com\/Phan-Trong-Hau\/skyhand|aistudio\.google\.com\/apikey|docs\.astral\.sh\/uv\/|nodejs\.org\/)/);
    }
    for (const path of all(html, /\/blob\/main\/([^"]+)"/g)) expect(read(path).length).toBeGreaterThan(0);
  });

  it("gives each box of commands its own name", () => {
    const names = all(html, /<pre\b[^>]*aria-label="([^"]+)"/g);
    expect(names.length).toBeGreaterThan(10);
    expect(new Set(names).size).toBe(names.length);
  });

  it("offers downloads only once there is a release", () => {
    expect(html).toContain("make package CHECK_FLAGS=--without-input");
    const after = renderDocs(lang, "1.2.3");
    expect(after).not.toContain("make package CHECK_FLAGS=--without-input\ncd");
    expect(after).toContain("sha256sum --check --ignore-missing SHA256SUMS");
    expect(after).toContain("./skyhand_1.2.3_amd64.deb");
    expect(after).toContain(`href="${REPO}/releases"`);
  });

  it("uses the app's own words", () => {
    const { start, settings, history, dock, bar, confirm, levels, key, stage } = app[lang];
    for (const word of [start, settings, dock.allowControl, levels.ask.name]) expect(words("start")).toContain(word);
    for (const word of [settings, key.save, TEXT[lang].changeKey]) expect(words("key")).toContain(word);
    for (const level of [levels.ask, levels.needed, levels.full]) expect(words("levels")).toContain(level.name);
    expect(words("talk")).toContain(dock.typeOnly);
    for (const word of [confirm.phrase("7"), confirm.allow, confirm.deny, bar.reconnecting, dock.allowControl, TEXT[lang].stopControl]) {
      expect(words("approve")).toContain(word);
    }
    for (const word of [history, dock.end, TEXT[lang].quit]) expect(words("sessions")).toContain(word);
    for (const word of [bar.watching, stage.stopSharing]) expect(words("privacy")).toContain(word);
    expect(words("trouble")).toContain(TEXT[lang].retry);
    expect(words("trouble")).toContain(TEXT[lang].portBusy(8765).split(",")[0]);
    expect(words("trouble")).toContain(TEXT[lang].setup.replace(/\.$/, ""));
  });

  it("keeps the numbers and the defaults of the code", () => {
    const find = (path: string, pattern: RegExp) => pattern.exec(read(path))![1]!;
    const live = "src/skyhand/live.py";
    const has = (id: string, value: string) => expect(words(id)).toMatch(new RegExp(`(?<![\\d.,])${value}(?![\\d])`));
    has("approve", find(live, /_CONFIRM_TIMEOUT = (\d+)/));
    has("approve", find(live, /_BUTTON_DELAY = (\d+)/));
    has("approve", find(live, /_MAX_WRONG_CODES = (\d+)/));
    has("approve", find(live, /_PHRASE_GAP = ([\d.]+)/).replace(".", lang === "vi" ? "," : "\\."));
    has("approve", find("src/skyhand/safety.py", /max_actions: int = (\d+)/));
    has("approve", find("src/skyhand/safety.py", /_FULL_ACTIONS = (\d+)/));
    has("talk", find(live, /_TYPING_BLOCK = (\d+)/));
    has("sessions", find("src/skyhand/history.py", /limit: int = (\d+)/));
    has("talk", Number(find("web/src/lib/protocol.ts", /MAX_TEXT = (\d+)/)).toLocaleString(lang).replace(".", "\\."));
    expect(words("key")).toContain(find("src/skyhand/config.py", /model: str = "([\w-]+)"/));
    // The keys that go with Ctrl unasked.
    const plain = /_PLAIN_CTRL_KEYS = \{(.*?)\}/s.exec(read(live))![1]!;
    expect(all(plain, /KEY_(\w+)/g).sort()).toEqual(["A", "C", "F", "L", "T", "TAB", "Y", "Z"]);
    expect(words("levels")).toMatch(/A, C, F, L, T, Y, Z(,| or) Tab/);
  });
});

/** The structure of a section, without its words; commands and ids must be the same. */
const shape = (block: Block): unknown => {
  if (typeof block === "string") return "text";
  if ("h" in block) return ["h", block.h[0]];
  if ("list" in block) return ["list", block.list.length];
  if ("steps" in block) return ["steps", block.steps.length];
  if ("code" in block) return ["code", block.code];
  if ("note" in block) return "note";
  return ["table", block.table.head.length, block.table.rows.map((row) => row.length)];
};

it.each([true, false])("says the same things in both languages (released: %s)", (released) => {
  const [first, second] = langs.map((lang) =>
    DOCS[lang](released).sections.map(({ id, blocks }) => [id, blocks.map(shape)]));
  expect(first).toEqual(second);
});

it("marks the Vietnamese in the English text", () => {
  const unmarked = JSON.stringify(DOCS.en(false)).replace(/<span lang='vi'>.*?<\/span>/g, "");
  expect(unmarked).not.toMatch(/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i);
});
