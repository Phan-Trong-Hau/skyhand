/** Builds the documentation's pages, with a layout of their own. Runs at build time: see outputs.ts. */
import type { Lang } from "../src/copy.ts";
import { RELEASE, REPO, VERSION } from "../src/release.ts";
import { markdown } from "./markdown.ts";
import { type Page, pathOf, readPages, wayTo } from "./pages.ts";
import { GROUPS, WORDS } from "./words.ts";

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; " +
  "connect-src 'self'; base-uri 'none'; form-action 'none'"; // the search and "Copy page" fetch

const each = <T>(items: readonly T[], render: (item: T) => string) => items.map(render).join("");

/** Where each anchor of the former single page went, for main.ts: "doctor" is now "./install/#doctor". */
function moved(pages: Page[], lang: Lang, release: string | null): Record<string, string> {
  return Object.fromEntries(
    pages.filter(({ name }) => name !== "index").flatMap(({ name, was, body }) => [
      ...markdown(body, name, lang, release).headings.map(({ id }) => [id, `${wayTo("index", name)}#${id}`]),
      ...was.map((id) => [id, wayTo("index", name)]),
    ]),
  );
}

export function renderDocs(lang: Lang, name: string, release = RELEASE): string {
  const t = WORDS[lang];
  const pages = readPages(lang);
  const at = pages.findIndex((page) => page.name === name);
  const page = pages[at];
  if (!page) throw new Error(`docs: there is no ${lang}/${name}.md`);
  const first = name === "index";
  const { html, headings } = markdown(page.body, name, lang, release);

  const docs = first ? "." : ".."; // the first page's folder
  const home = `${docs}/..`; // the language's top
  const root = lang === "vi" ? `${home}/..` : home;
  const logo = `${root}/../assets/logo/skyhand.svg`;
  const title = `${page.title} · ${t.site}`;

  const language = (code: Lang, label: string, name: string) =>
    code === lang
      ? `<a href="./" lang="${code}" hreflang="${code}" aria-label="${label}, ${name}" aria-current="true">${label}</a>`
      : `<a href="${root}/${code === "vi" ? "vi/" : ""}${pathOf(page.name)}" lang="${code}" hreflang="${code}" aria-label="${label}, ${name}">${label}</a>`;
  const menu = each(GROUPS, (group) => `<p>${t.groups[group]}</p><ul>${each(
    pages.filter((other) => other.group === group),
    (other) => `<li><a href="${wayTo(name, other.name)}"${other === page ? ' aria-current="page"' : ""}>${other.title}</a></li>`,
  )}</ul>`);
  // Each has the anchor of the former section, for those who come without JavaScript.
  const topics = first
    ? `<h2 id="pages"><a href="#pages">${t.topics}</a></h2><ul class="topics">${each(pages.slice(1), (other) => `<li${other.was[0] ? ` id="${other.was[0]}"` : ""}><a href="${wayTo(name, other.name)}">${other.title}</a><p>${other.description}</p></li>`)}</ul>`
    : "";
  const here = headings.length > 1
    ? `<nav aria-label="${t.here}" class="here"><p>${t.here}</p><ul>${each(headings, ({ id, title }) => `<li><a href="#${id}">${title}</a></li>`)}</ul></nav>`
    : "";
  const turn = (other: Page | undefined, rel: "prev" | "next", label: string) => other
    ? `<a href="${wayTo(name, other.name)}" rel="${rel}"><span>${label}</span>${other.title}</a>`
    : "";
  const old = first ? ` data-moved="${JSON.stringify(moved(pages, lang, release)).replaceAll('"', "&quot;")}"` : "";

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${CSP}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="referrer" content="no-referrer" />
  <title>${title}</title>
  <meta name="description" content="${page.description}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${page.description}" />
  <link rel="icon" type="image/svg+xml" href="${logo}" />
  <link rel="alternate" type="text/markdown" href="${docs}/${name}.md" title="Markdown" />
  <script src="/docs/theme.js"></script>
  <link rel="stylesheet" href="/docs/docs.css" />
  <script type="module" src="/docs/main.ts"></script>
</head>
<body data-docs="${docs}/"${old}>
  <a href="#content" class="skip">${t.skip}</a>
  <header class="bar">
    <button type="button" class="menu-button" popovertarget="menu">${t.menu}</button>
    <a href="${home}/" class="brand"><img src="${logo}" alt="" width="22" height="22" />skyhand</a>
    <a href="${docs}/" class="docs-link">${t.docs}</a>
    <span class="version">${release ? `v${release}` : `v${VERSION} · ${t.unreleased}`}</span>
    <search hidden>
      <input type="search" placeholder="${t.search}" aria-label="${t.search}" role="combobox" aria-expanded="false" aria-controls="results" aria-autocomplete="list" autocomplete="off" spellcheck="false" aria-keyshortcuts="/" /><kbd aria-hidden="true">/</kbd>
      <ul id="results" role="listbox" aria-label="${t.search}" hidden></ul>
      <p role="status" class="sr-only" data-nothing="${t.nothing}"></p>
    </search>
    <div class="tools">
      <nav aria-label="${t.language}">${language("en", "EN", "English")}${language("vi", "VI", "Tiếng Việt")}</nav>
      <select id="theme" aria-label="${t.theme}" hidden>${each(["system", "light", "dark"] as const, (id) => `<option value="${id}">${t.themes[id]}</option>`)}</select>
      <a href="${REPO}">GitHub</a>
    </div>
  </header>
  <div class="columns">
    <nav id="menu" popover aria-label="${t.menu}" class="sidebar">${menu}<a href="${REPO}" class="outside">GitHub</a></nav>
    <main id="content" tabindex="-1">
      <article>
        <h1${first ? ' id="start"' : ""}>${page.title}</h1>
        <p class="lead">${page.description}</p>
        <div class="actions"><button type="button" id="copy-page" hidden data-copied="${t.copied}">${t.copyPage}</button><a href="${docs}/${name}.md" type="text/markdown">${t.markdown}</a></div>
        ${html}${topics}
      </article>
      <nav aria-label="${t.turn}" class="turn">${turn(pages[at - 1], "prev", t.previous)}${turn(pages[at + 1], "next", t.next)}</nav>
      <p id="copied" role="status" class="sr-only" data-copied="${t.copied}"></p>
    </main>
    ${here}
  </div>
</body>
</html>
`;
}
