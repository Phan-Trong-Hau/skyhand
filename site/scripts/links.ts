/** Finds links and files that a built site names but does not have, as a server under `top` would answer. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const HOST = "https://site.test";

export function brokenLinks(dist: string, top = "/skyhand/"): string[] {
  const files = new Set(readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((file) => statSync(join(dist, file)).isFile()));
  const read = (file: string) => readFileSync(join(dist, file), "utf8");
  const broken: string[] = [];

  /** `base` is what the address starts from. */
  function follow(from: string, href: string, base: string) {
    const { host, pathname, hash } = new URL(href, base);
    if (host !== new URL(HOST).host) return;
    const path = pathname.startsWith(top) ? decodeURIComponent(pathname.slice(top.length)) : null;
    const file = path === "" || path?.endsWith("/") ? `${path}index.html` : path;
    if (file === null || !files.has(file)) broken.push(`${from}: ${href}`);
    else if (hash && file.endsWith(".html") && !read(file).includes(` id="${decodeURIComponent(hash.slice(1))}"`)) broken.push(`${from}: ${href} has no such part`);
  }

  for (const file of files) {
    const at = `${HOST}${top}${file}`;
    if (file.endsWith(".html")) {
      const html = read(file).replaceAll("&amp;", "&");
      const base = new URL(/<base href="([^"]+)"/.exec(html)?.[1] ?? "", at).href;
      for (const [, href] of html.matchAll(/<(?!base\b)[^>]*?\s(?:href|src|data-src)="([^"]*)"/g)) follow(file, href!, base);
      for (const [, set] of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const one of set!.split(",")) follow(file, one.trim().split(/\s/)[0]!, base);
      for (const [, href] of html.matchAll(/http-equiv="refresh" content="\d+; url=([^"]+)"/g)) follow(file, href!, base);
    } else if (file.endsWith(".css")) {
      for (const [, href] of read(file).matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!href!.startsWith("#")) follow(file, href!, at);
    }
  }
  return broken;
}
