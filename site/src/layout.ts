/** What the landing pages share: the head, the floating header, the footer, and boxes for commands. */
import { type Copy, COPY, type Lang } from "./copy.ts";
import { icon } from "./icons.ts";
import { REPO } from "./release.ts";

export const KEY_PAGE = "https://aistudio.google.com/apikey";
export type PageName = keyof Copy["pages"];

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; " +
  "frame-src 'self'; base-uri 'none'; form-action 'none'"; // the frame holds the demo

export const each = <T>(items: readonly T[], render: (item: T, i: number) => string) => items.map(render).join("");

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** `name` tells the boxes of a page apart, for screen readers. */
export function codeBox(command: string, name: string, { install }: Copy): string {
  const label = `${install.command}: ${name}`;
  return `<div class="code"><pre tabindex="0" role="group" aria-label="${label}"><code>${escape(command)}</code></pre><button type="button" hidden data-copied="${install.copied}"><span>${install.copy}</span><span class="sr-only"> ${label}</span></button></div>`;
}

interface Page {
  lang: Lang;
  name: PageName;
  title: string;
  description: string;
  script: string; // from site/, as the styles are
  styles: string[];
  body: string; // attributes
}

const MENU = ["try", "features", "safety", "privacy", "install"] as const;

/**
 * English is at the top, Vietnamese in vi/, and each page but the first in a folder of its own. Links are
 * relative, so the site works in any folder. `main` is given the way to the site's top.
 */
export function layout({ lang, name, title, description, script, styles, body }: Page, main: (root: string) => string): string {
  const t = COPY[lang];
  const home = name === "home" ? "." : ".."; // the language's first page
  const root = lang === "vi" ? (name === "home" ? ".." : "../..") : home;
  const logo = `${root}/../assets/logo/skyhand.svg`;
  const language = (code: Lang, label: string, full: string) => {
    const current = code === lang;
    const href = current ? "./" : `${root}/${code === "vi" ? "vi/" : ""}${name === "home" ? "" : `${name}/`}`;
    return `<a href="${href}" lang="${code}" hreflang="${code}" aria-label="${label}, ${full}" ${current ? 'aria-current="true"' : ""}
      class="grid h-9 min-w-9 place-items-center rounded-full px-2 text-[13px] font-semibold text-ink-2 hover:text-ink aria-[current]:bg-raised aria-[current]:text-ink aria-[current]:shadow-control">${label}</a>`;
  };
  const item = "flex h-10 items-center rounded-full px-3 text-[14px] font-medium text-ink-2 hover:text-ink aria-[current]:bg-raised aria-[current]:text-ink aria-[current]:shadow-control";
  const items = (className: string) =>
    each(MENU, (page) => `<a href="${page === name ? "./" : `${home}/${page}/`}" ${page === name ? 'aria-current="page"' : ""} class="${item} ${className}">${t.pages[page].nav}</a>`) +
    `<a href="${home}/docs/" class="${item} ${className}">${t.nav.docs}</a>`;
  const footer = [
    [`${home}/docs/`, t.nav.docs], [`${name === "features" ? "" : `${home}/features/`}#limits`, t.footer.limits],
    [REPO, t.footer.source], [`${REPO}/issues`, t.footer.issues],
  ] as const;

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
  ${each(styles, (file) => `<link rel="stylesheet" href="/${file}" />`)}
  <script type="module" src="/${script}"></script>
</head>
<body${body}>
  <a href="#main" class="skip">${t.skip}</a>

  <header class="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-between gap-2 p-3 sm:p-4 lg:justify-center">
    <nav aria-label="${t.nav.label}" class="glass pointer-events-auto flex h-13 items-center gap-1 rounded-full p-1.5 pl-4">
      <a href="${home}/" ${name === "home" ? 'aria-current="page"' : ""} class="mr-2 flex items-center gap-2 rounded-full text-[16px] font-semibold tracking-[-.02em]">
        <img src="${logo}" alt="" width="24" height="24" />skyhand
      </a>
      ${items("max-lg:hidden")}
      <a href="${REPO}" class="press ml-1 flex h-10 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas max-lg:hidden">GitHub</a>
      <button type="button" popovertarget="menu" class="press flex h-10 cursor-pointer items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas lg:hidden">${t.nav.menu}</button>
    </nav>
    <nav aria-label="${t.nav.language}" class="glass pointer-events-auto flex h-13 items-center rounded-full p-2 lg:absolute lg:right-4">
      ${language("en", "EN", "English")}${language("vi", "VI", "Tiếng Việt")}
    </nav>
  </header>
  <nav id="menu" popover aria-label="${t.nav.menu}" class="menu">${items("text-[17px]! h-12!")}<a href="${REPO}" class="${item} text-[17px]! h-12!">GitHub</a></nav>

  <main id="main" tabindex="-1">
    ${main(root)}
    <p id="copied" role="status" class="sr-only"></p>
  </main>

  <footer class="mx-auto flex max-w-[1144px] flex-wrap items-center justify-between gap-x-10 gap-y-3 px-5 pb-12 pt-8 text-[14px] text-ink-2 sm:px-8">
    <p>${t.footer.license}</p>
    <ul class="flex flex-wrap gap-x-6">
      ${each(footer, ([href, label]) => `<li><a href="${href}" class="flex min-h-9 items-center hover:text-ink">${label}</a></li>`)}
    </ul>
  </footer>
  <p class="wordmark" aria-hidden="true"><span data-wordmark>skyhand</span></p>
</body>
</html>
`;
}

/** A link with an arrow; one that leaves the site points up. */
export const link = (href: string, label: string, className = "") =>
  `<a href="${href}" class="link ${className}">${label}${icon(href.startsWith("http") ? "ArrowUpRight" : "ArrowRight", "size-4 shrink-0")}</a>`;
