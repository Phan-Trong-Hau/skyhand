/** What every page shares: the head, the floating header, the footer, and boxes for commands. */
import { type Copy, COPY, type Lang } from "./copy.ts";
import { icon } from "./icons.ts";
import { REPO } from "./release.ts";

export const KEY_PAGE = "https://aistudio.google.com/apikey";

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; " +
  "frame-src 'self'; base-uri 'none'; form-action 'none'"; // the frame holds the demo

export const each = <T>(items: readonly T[], render: (item: T, i: number) => string) => items.map(render).join("");

export const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** `name` tells the boxes of a page apart, for screen readers. */
export function codeBox(command: string, name: string, { install }: Copy): string {
  const label = `${install.command}: ${name}`;
  return `<div class="code"><pre tabindex="0" role="group" aria-label="${label}"><code>${escape(command)}</code></pre><button type="button" hidden data-copied="${install.copied}"><span>${install.copy}</span><span class="sr-only"> ${label}</span></button></div>`;
}

interface Page {
  lang: Lang;
  title: string;
  description: string;
  path?: string; // under the language's top, such as "docs/install/"; the landing page is at the top
  script: string; // from site/, as the styles are
  styles?: string[]; // besides style.css
}

/** The way up from a path such as "vi/docs/", without the last slash. */
const up = (path: string) => path.replace(/[^/]+\//g, "../").slice(0, -1) || ".";

/** `after` follows the footer. English is at the top, Vietnamese in vi/, and links are relative, so the site works in any folder. */
export function layout({ lang, title, description, path = "", script, styles = [] }: Page, main: string, after = ""): string {
  const t = COPY[lang];
  const root = up(`${lang === "vi" ? "vi/" : ""}${path}`);
  const home = `${up(path)}/`;
  const logo = `${root}/../assets/logo/skyhand.svg`;
  const language = (code: Lang, label: string, name: string) => {
    const current = code === lang;
    const href = current ? "./" : `${root}/${code === "vi" ? "vi/" : ""}${path}`;
    return `<a href="${href}" lang="${code}" hreflang="${code}" aria-label="${label}, ${name}" ${current ? 'aria-current="page"' : ""}
      class="grid h-9 min-w-9 place-items-center rounded-full px-2 text-[13px] font-semibold text-ink-2 hover:text-ink aria-[current]:bg-raised aria-[current]:text-ink aria-[current]:shadow-control">${label}</a>`;
  };
  const anchor = (id: string) => `${path ? home : ""}#${id}`;
  const guide = path === "docs/" ? "./" : `${home}docs/`;
  const item = "flex h-10 items-center rounded-full px-3 text-[14px] font-medium text-ink-2 hover:text-ink";

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${CSP}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="referrer" content="no-referrer" />
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <link rel="icon" type="image/svg+xml" href="${logo}" />
  ${each(["src/style.css", ...styles], (file) => `<link rel="stylesheet" href="/${file}" />`)}
  <script type="module" src="/${script}"></script>
</head>
<body>
  <a href="#main" class="skip">${t.skip}</a>

  <header class="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-between gap-2 p-3 sm:p-4 lg:justify-center">
    <nav aria-label="${t.nav.label}" class="glass pointer-events-auto flex h-13 items-center gap-1 rounded-full p-1.5 pl-4">
      <a href="${home}" class="mr-2 flex items-center gap-2 rounded-full text-[16px] font-semibold tracking-[-.02em]">
        <img src="${logo}" alt="" width="24" height="24" />skyhand
      </a>
      ${each(t.nav.items, ([id, label]) => `<a href="${anchor(id!)}" class="${item} max-lg:hidden">${label}</a>`)}
      <a href="${guide}" ${path === "docs/" ? 'aria-current="page"' : path ? 'aria-current="true"' : ""} class="${item} aria-[current]:text-ink">${t.nav.docs}</a>
      <a href="${REPO}" class="press ml-1 flex h-10 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas max-sm:hidden">GitHub</a>
    </nav>
    <nav aria-label="${t.nav.language}" class="glass pointer-events-auto flex h-13 items-center rounded-full p-2 lg:absolute lg:right-4">
      ${language("en", "EN", "English")}${language("vi", "VI", "Tiếng Việt")}
    </nav>
  </header>

  <main id="main" tabindex="-1">
${main}
    <p id="copied" role="status" class="sr-only"></p>
  </main>

  <footer class="mx-auto flex max-w-[1144px] flex-wrap items-start justify-between gap-x-10 gap-y-6 px-5 pb-12 pt-8 text-[14px] text-ink-2 sm:px-8">
    <div>
      <p class="flex items-center gap-2 text-[16px] font-semibold tracking-[-.02em] text-ink"><img src="${logo}" alt="" width="24" height="24" />skyhand</p>
      <p class="mt-2">${t.footer.line}</p>
      <p>${t.footer.apart}</p>
    </div>
    <ul class="flex flex-wrap gap-x-6">
      ${each([[guide, t.nav.docs], [REPO, t.footer.source], [`${REPO}/issues`, t.footer.issues], [anchor("limits"), t.footer.limits]], ([href, label]) => `<li><a href="${href}" class="flex min-h-9 items-center hover:text-ink">${label}</a></li>`)}
    </ul>
  </footer>${after}
</body>
</html>
`;
}

/** A link with an arrow; one that leaves the site points up. */
export const link = (href: string, label: string, className = "") =>
  `<a href="${href}" class="link ${className}">${label}${icon(href.startsWith("http") ? "ArrowUpRight" : "ArrowRight", "size-4 shrink-0")}</a>`;
