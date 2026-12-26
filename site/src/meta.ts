/** What a page's head tells browsers, search engines and those who show a link to it. Runs at build time only. */
import type { Lang } from "./copy.ts";

/** Where the site will be, for what cannot be relative: pictures of links, the sitemap and 404.html. The deploy workflow sets it. */
export const SITE = `${(process.env.SITE_URL || "https://phan-trong-hau.github.io/skyhand").replace(/\/+$/, "")}/`;

const LOCALES: Record<Lang, string> = { en: "en_US", vi: "vi_VN" };

/** `logo` is the way to assets/logo/, which the build follows. */
export const icons = (logo: string) => `<link rel="icon" type="image/png" sizes="32x32" href="${logo}/skyhand-32.png" />
  <link rel="icon" type="image/svg+xml" sizes="any" href="${logo}/skyhand.svg" />
  <link rel="apple-touch-icon" href="${logo}/skyhand-256.png" />`;

interface Shared {
  lang: Lang;
  path: string; // from the site's top
  type: "website" | "article";
  title: string;
  description: string;
}

/** The card that chats and social sites show for a link. The pictures are in public/. */
export const card = ({ lang, path, type, title, description }: Shared) => `<meta property="og:type" content="${type}" />
  <meta property="og:site_name" content="Skyhand" />
  <meta property="og:locale" content="${LOCALES[lang]}" />
  <meta property="og:url" content="${SITE}${path}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:image" content="${SITE}card-${lang}.jpg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="Skyhand" />
  <meta name="twitter:card" content="summary_large_image" />`;

/** `paths` are the English pages; each is also in vi/. */
export function sitemap(paths: string[]): string {
  const alternates = (path: string) =>
    [["en", ""], ["vi", "vi/"], ["x-default", ""]].map(([code, folder]) =>
      `<xhtml:link rel="alternate" hreflang="${code}" href="${SITE}${folder}${path}"/>`).join("");
  const urls = paths.flatMap((path) => ["", "vi/"].map((folder) => `<url><loc>${SITE}${folder}${path}</loc>${alternates(path)}</url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
