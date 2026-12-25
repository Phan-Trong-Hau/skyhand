/** The landing pages, in each language, and the files that each one loads. Runs at build time, in vite.config.ts. */
import { COPY, type Lang } from "./copy.ts";
import { installSection } from "./install.ts";
import { layout, type PageName } from "./layout.ts";
import { RELEASE } from "./release.ts";
import { attribute, home } from "./sections.ts";

interface Page {
  styles: string[]; // in src/css/, besides style.css
  main: (lang: Lang, root: string, release: string | null) => string;
}

export const PAGES: Record<PageName, Page> = {
  home: { styles: ["home", "try", "features", "safety"], main: home },
  install: { styles: ["install"], main: (lang, _, release) => installSection(lang, release) },
};

/** An anchor of the first page that is a page now: pages/common.ts goes there. */
export const MOVED = { install: "install/" };

/** Addresses that were pages for a while, and the parts of the first page that they lead to. */
export const REDIRECTS = { try: "demo", features: "what", safety: "safety", privacy: "privacy" };

/** `release` is for the tests: the page before and after the first one. */
export function renderPage(lang: Lang, name: PageName = "home", release = RELEASE): string {
  const { styles, main } = PAGES[name];
  const { title, description } = COPY[lang].pages[name];
  return layout(
    {
      lang,
      name,
      title,
      description,
      script: `src/pages/${name}.ts`,
      styles: ["src/style.css", ...styles.map((style) => `src/css/${style}.css`)],
      body: name === "home" ? ` data-moved="${attribute(MOVED)}"` : "",
    },
    (root) => main(lang, root, release),
  );
}

/** Needs neither a server nor a script. */
const redirect = (lang: Lang, id: string) => `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="robots" content="noindex" />
  <meta http-equiv="refresh" content="0; url=../#${id}" />
  <title>skyhand</title>
</head>
<body><a href="../#${id}">skyhand</a></body>
</html>
`;

/** Every page by its file in the site. */
export const pageFiles = (): Map<string, () => string> =>
  new Map((["en", "vi"] as const).flatMap((lang) => {
    const folder = lang === "vi" ? "vi/" : "";
    return [
      ...(Object.keys(PAGES) as PageName[]).map((name) =>
        [`${folder}${name === "home" ? "" : `${name}/`}index.html`, () => renderPage(lang, name)] as const),
      ...Object.entries(REDIRECTS).map(([path, id]) => [`${folder}${path}/index.html`, () => redirect(lang, id)] as const),
    ];
  }));
