/** The landing pages, in each language, and the files that each one loads. Runs at build time, in vite.config.ts. */
import { COPY, type Lang } from "./copy.ts";
import { installSection } from "./install.ts";
import { layout, type PageName } from "./layout.ts";
import { RELEASE } from "./release.ts";
import { attribute, features, home, MOVED, privacy, safety, tryIt } from "./sections.ts";

interface Page {
  script: string; // in src/pages/
  style?: string; // in src/css/, besides style.css
  main: (lang: Lang, root: string, release: string | null) => string;
}

export const PAGES: Record<PageName, Page> = {
  home: { script: "home", style: "home", main: home },
  try: { script: "try", style: "try", main: tryIt },
  features: { script: "features", style: "features", main: features },
  safety: { script: "plain", style: "safety", main: safety },
  privacy: { script: "plain", main: privacy },
  install: { script: "install", style: "install", main: (lang, _, release) => installSection(lang, release) },
};

/** `release` is for the tests: the page before and after the first one. */
export function renderPage(lang: Lang, name: PageName = "home", release = RELEASE): string {
  const { script, style, main } = PAGES[name];
  const { title, description } = COPY[lang].pages[name];
  return layout(
    {
      lang,
      name,
      title,
      description,
      script: `src/pages/${script}.ts`,
      styles: ["src/style.css", ...(style ? [`src/css/${style}.css`] : [])],
      body: name === "home" ? ` data-moved="${attribute(MOVED)}"` : "",
    },
    (root) => main(lang, root, release),
  );
}

/** Every page by its file in the site. */
export const pageFiles = (): Map<string, () => string> =>
  new Map((["en", "vi"] as const).flatMap((lang) =>
    (Object.keys(PAGES) as PageName[]).map((name) =>
      [`${lang === "vi" ? "vi/" : ""}${name === "home" ? "" : `${name}/`}index.html`, () => renderPage(lang, name)] as const)));
