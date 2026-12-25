/** Turns a page's file into HTML for people and plain Markdown for agents. README.md says what may be in one. */
import { Marked, type Tokens } from "marked";
import type { Lang } from "../src/copy.ts";
import { downloads, REPO } from "../src/release.ts";
import { type Page, wayTo } from "./pages.ts";
import { WORDS } from "./words.ts";

const REPO_ROOT = "../../../"; // from a page's file, so that the links also work on GitHub
const HEADING = /^(.*) \{#([\w-]+)\}$/s;
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export interface Rendered {
  html: string;
  headings: { id: string; title: string }[];
}

/** Fills in {{command}} and {{repo}}, and keeps one of {{#released}} and {{#unreleased}}. */
export function fill(text: string, release: string | null): string {
  const values: Record<string, string> = { ...downloads(release).commands, repo: REPO };
  return text
    .replace(/^\{\{#(un)?released\}\}\n(.*?)^\{\{\/\1released\}\}\n/gms, (_, un: string | undefined, part: string) =>
      Boolean(un) === (release === null) ? part : "")
    .replace(/\{\{(.*?)\}\}/g, (_, name: string) => {
      if (!Object.hasOwn(values, name)) throw new Error(`docs: there is no {{${name}}}`);
      return values[name]!;
    });
}

const inRepo = (href: string) => (href.startsWith(REPO_ROOT) ? `${REPO}/blob/main/${href.slice(REPO_ROOT.length)}` : null);

function target(href: string, page: string): string {
  const other = /^([\w-]+)\.md(#.*)?$/.exec(href);
  return inRepo(href) ?? (other ? `${wayTo(page, other[1]!)}${other[2] ?? ""}` : href);
}

export function markdown(text: string, page: string, lang: Lang, release: string | null): Rendered {
  const headings: Rendered["headings"] = [];
  const t = WORDS[lang];
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const [, title, id] = HEADING.exec(this.parser.parseInline(tokens)) ?? [];
        if (!title || !id || depth !== 2) throw new Error(`docs: a heading in ${page}.md is not "## Title {#id}"`);
        headings.push({ id, title });
        return `<h2 id="${id}"><a href="#${id}">${title}</a></h2>\n`;
      },
      code({ text, lang: info = "" }) {
        const [, language, name] = /^(\w+) (.+)$/.exec(info) ?? [];
        if (!name) throw new Error(`docs: a box of code in ${page}.md needs a language and a name`);
        const label = `${t.commands}: ${name}`;
        return `<div class="code"><div class="code-bar"><span>${language}</span><button type="button" hidden data-copy><span>${t.copy}</span><span class="sr-only"> ${label}</span></button></div><pre tabindex="0" role="group" aria-label="${label}"><code class="language-${language}">${escape(text)}</code></pre></div>\n`;
      },
      blockquote({ tokens }) {
        return `<div role="note" class="callout"><p class="callout-title">${t.warning}</p>${this.parser.parse(tokens)}</div>\n`;
      },
      link({ href, tokens }) {
        return `<a href="${target(href, page)}">${this.parser.parseInline(tokens)}</a>`;
      },
      table({ header, rows }) {
        const cell = ({ tokens }: Tokens.TableCell) => this.parser.parseInline(tokens);
        const row = ([first, ...rest]: Tokens.TableCell[]) =>
          `<tr><th scope="row">${cell(first!)}</th>${rest.map((item) => `<td>${cell(item)}</td>`).join("")}</tr>`;
        return `<div class="table" tabindex="0" role="group" aria-label="${header.map(({ text }) => text).join(", ")}"><table><thead><tr>${header.map((head) => `<th scope="col">${cell(head)}</th>`).join("")}</tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>\n`;
      },
    },
  });
  return { html: marked.parse(fill(text, release), { async: false }), headings };
}

/** The page as Markdown that needs nothing else: links to pages lead to their .md, which lie side by side. */
export function plain({ title, description, body }: Page, lang: Lang, release: string | null): string {
  const text = fill(body, release)
    .replace(/^(## .*) \{#[\w-]+\}$/gm, "$1")
    .replace(/^```(\w+) .+$/gm, "```$1")
    .replace(/^> /gm, `> **${WORDS[lang].warning}:** `)
    .replace(/<span lang='\w+'>(.*?)<\/span>/g, "$1")
    .replace(/\]\(([^)]+)\)/g, (link, href: string) => (inRepo(href) ? `](${inRepo(href)})` : link));
  return `# ${title}\n\n> ${description}\n\n${text.trim()}\n`;
}
