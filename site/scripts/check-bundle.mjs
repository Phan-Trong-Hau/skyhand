/** Fails the build if the site breaks its JS budgets or loads anything from another host. */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import { SITE } from "../src/meta.ts";
import { lostNotices } from "./legal.ts";
import { brokenLinks } from "./links.ts";

/** For each page, in KB, gzipped: what it loads at once, and with all that comes later. */
const PAGES = {
  "": [5, 71], // the orb; then GSAP and ScrollTrigger (45), the 3D scenes, the keyboard to try, the sounds, the demo's desktop
  "install/": [3, 48],
  "docs/": [3, 3], // the search, copying and the theme
};
/** In the demo's own frame, when the reader comes near: the app's own window, with React and both languages, and what it plays by itself. */
const DEMO = 165;
/** The styles of a landing page. */
const STYLES = 11;
const dist = join(import.meta.dirname, "../dist");
const files = readdirSync(dist, { recursive: true });
const read = (file) => readFileSync(join(dist, file), "utf8");
const problems = [];

const scripts = new Map(files.filter((file) => file.endsWith(".js")).map((file) => [basename(file), read(file)]));

/** The scripts that a page loads at once, and with `later` those that they may fetch. */
function loaded(page, later) {
  const found = new Set();
  const visit = (name) => {
    if (found.has(name) || !scripts.has(name)) return;
    found.add(name);
    const text = scripts.get(name);
    for (const [, next] of text.matchAll(/(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) visit(next);
    if (later) for (const [, next] of text.matchAll(/import\(\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) visit(next);
  };
  for (const [, name] of read(page).matchAll(/<(?:script|link)\b[^>]*\/([\w.-]+\.js)"/g)) visit(name);
  if (found.size === 0) problems.push(`${page} loads no script`);
  return [...found];
}

const counted = new Set();
const kb = (texts) => texts.reduce((sum, text) => sum + gzipSync(text).length, 0) / 1024;
function check(what, size, budget) {
  console.log(`${what}: ${size.toFixed(1)} KB gzipped of ${budget} KB`);
  if (size > budget) problems.push(`${what} is over ${budget} KB gzipped`);
}
function checkScripts(page, later, budget) {
  const found = loaded(page, later);
  for (const name of found) counted.add(name);
  check(`JS, ${page}${later ? ", in the end" : ""}`, kb(found.map((name) => scripts.get(name))), budget);
}
for (const [page, [start, end]] of Object.entries(PAGES)) {
  for (const lang of ["", "vi/"]) {
    checkScripts(`${lang}${page}index.html`, false, start);
    checkScripts(`${lang}${page}index.html`, true, end);
  }
  if (page === "docs/") continue;
  const styles = [...read(`${page}index.html`).matchAll(/<link rel="stylesheet"[^>]*href="(?:\.\.?\/)*([^"]+)"/g)].map(([, file]) => read(file));
  check(`CSS, ${page}index.html`, kb(styles), STYLES);
  // The page's own styles win over the shared ones only when they come later.
  if (!styles[0]?.includes(".skip")) problems.push(`${page}index.html does not load src/style.css first`);
}
checkScripts("demo/index.html", true, DEMO);
for (const name of scripts.keys()) if (!counted.has(name)) problems.push(`${name} is in no budget`);

const docs = ["en", "vi"].flatMap((lang) =>
  readdirSync(join(import.meta.dirname, "../docs", lang)).flatMap((file) => {
    const path = join(lang === "vi" ? "vi" : "", "docs", file);
    return [path, path.replace(/index\.md$/, "index.html").replace(/\.md$/, "/index.html")];
  }));
const old = ["try", "features", "safety", "privacy"].flatMap((name) => [`${name}/index.html`, `vi/${name}/index.html`]);
for (const page of ["demo/index.html", ...old, "404.html", "card-en.jpg", "card-vi.jpg", "sitemap.xml", "licenses.txt", "llms.txt", "llms-full.txt", ...docs]) {
  if (!files.includes(page)) problems.push(`${page} is missing`);
}
for (const file of files.filter((file) => /\.(js|css|html)$/.test(file))) {
  const text = read(file);
  // Links to other sites are fine; anything the browser would load is not.
  const loads = /(?:url\(|@import|\b(?:src|srcset)=|<link\b[^>]*\bhref=)\s*["']?(?:https?:)?\/\//;
  if (loads.test(text)) problems.push(`${file} loads from another host`);
  if (file.endsWith(".html") && /<script(?![^>]*\bsrc=)/.test(text)) problems.push(`${file} has an inline script`);
}

/** The documentation's search index, in KB, gzipped. It is fetched when the reader goes to the search box. */
const SEARCH = 20;
for (const file of files.filter((file) => file.endsWith("search.json"))) {
  check(file, kb([read(file)]), SEARCH);
}

/** The sounds of the keys and the mouse, in KB. They are fetched at the first press, so no page or style may name them. */
const SOUNDS = 36;
const sounds = files.filter((file) => file.endsWith(".mp3"));
const heard = sounds.reduce((sum, file) => sum + readFileSync(join(dist, file)).length, 0) / 1024;
console.log(`Sounds: ${heard.toFixed(1)} KB of ${SOUNDS} KB`);
if (!sounds.length || heard > SOUNDS) problems.push(`the sounds are missing or over ${SOUNDS} KB`);
for (const file of files.filter((file) => /\.(css|html)$/.test(file))) if (read(file).includes(".mp3")) problems.push(`${file} loads a sound at once`);

for (const name of lostNotices([...scripts.values()].join("\n"))) problems.push(`the copyright notice of GSAP's ${name} is not in the scripts`);

for (const link of brokenLinks(dist, new URL(SITE).pathname)) problems.push(`broken link in ${link}`);

for (const problem of problems) console.error(`error: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
