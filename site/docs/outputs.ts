/** Every file of the documentation, by its path in the site: the pages, their Markdown, the search and llms.txt. */
import type { Lang } from "../src/copy.ts";
import { RELEASE } from "../src/release.ts";
import { markdown, plain } from "./markdown.ts";
import { pathOf, readPages, wayTo } from "./pages.ts";
import { renderDocs } from "./render.ts";
import type { Entry } from "./search.ts";
import { GROUPS, WORDS } from "./words.ts";

const LANGS: Lang[] = ["en", "vi"];
const top = (lang: Lang) => (lang === "vi" ? "vi/" : "");
const SUMMARY =
  "skyhand is an open-source voice desktop agent for Linux (Pop!_OS COSMIC, Wayland). Gemini Live hears the user and sees " +
  "the screen; a local Python server moves the real mouse and presses real keys, behind permission levels, approvals and STOP.";

export const htmlFiles = (): Map<string, () => string> =>
  new Map(LANGS.flatMap((lang) =>
    readPages(lang).map(({ name }) => [`${top(lang)}${pathOf(name)}index.html`, () => renderDocs(lang, name)] as const)));

/** One entry for a page's beginning and one for each heading. */
export function searchIndex(lang: Lang, release = RELEASE): Entry[] {
  const text = (html: string) =>
    html.replace(/<button.*?<\/button>|<div class="code-bar">.*?<\/div>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
  return readPages(lang).flatMap(({ name, title, description, body }) => {
    const { html, headings } = markdown(body, name, lang, release);
    const [start, ...parts] = html.split(/<h2 .*?<\/h2>/s);
    const url = wayTo("index", name);
    return [
      { url, page: title, part: "", text: `${description} ${text(start!)}` },
      ...parts.map((part, i) => ({ url: `${url}#${headings[i]!.id}`, page: title, part: text(headings[i]!.title), text: text(part) })),
    ];
  });
}

export function llmsIndex(): string {
  const pages = readPages("en");
  const sections = GROUPS.map((group) =>
    `## ${WORDS.en.groups[group]}\n\n${pages.filter((page) => page.group === group)
      .map(({ name, title, description }) => `- [${title}](docs/${name}.md): ${description}`).join("\n")}`);
  return `# skyhand\n\n> ${SUMMARY}\n\nAll pages in one file: [llms-full.txt](llms-full.txt)\n\n${sections.join("\n\n")}\n\n## Optional\n\n${readPages("vi")
    .map(({ name, title, description }) => `- [${title}](vi/docs/${name}.md): ${description}`).join("\n")}\n`;
}

export const llmsFull = (release = RELEASE): string =>
  `# skyhand\n\n> ${SUMMARY}\n\n${readPages("en").map((page) => `<!-- docs/${page.name}.md -->\n\n${plain(page, "en", release)}`).join("\n")}`;

export const textFiles = (): Map<string, () => string> =>
  new Map([
    ...LANGS.flatMap((lang) => [
      ...readPages(lang).map((page) => [`${top(lang)}docs/${page.name}.md`, () => plain(page, lang, RELEASE)] as const),
      [`${top(lang)}docs/search.json`, () => JSON.stringify(searchIndex(lang))] as const,
    ]),
    ["llms.txt", llmsIndex],
    ["llms-full.txt", () => llmsFull()],
  ]);
