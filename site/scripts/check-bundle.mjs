/** Fails the build if the site breaks its JS budgets or loads anything from another host. */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";

/** In KB, gzipped. Only the first is loaded before the page is painted. */
const BUDGETS = {
  start: 4, // the orb and the copy buttons
  page: 66, // with all that comes later: GSAP and ScrollTrigger (46), the 3D scenes, the keyboard to try, the sounds, the demo's desktop
  docs: 1, // all that the documentation loads: the copy buttons and the mark in its contents
  demo: 152, // in its own frame, when the reader comes near: the app's own window, with React and both languages
};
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

const parts = { start: loaded("index.html", false), page: loaded("index.html", true), docs: loaded("docs/index.html", true), demo: loaded("demo/index.html", true) };
for (const [part, names] of Object.entries(parts)) {
  const size = names.reduce((sum, name) => sum + gzipSync(scripts.get(name)).length, 0) / 1024;
  console.log(`JS, ${part}: ${size.toFixed(1)} KB gzipped of ${BUDGETS[part]} KB`);
  if (size > BUDGETS[part]) problems.push(`the JS of "${part}" is over ${BUDGETS[part]} KB gzipped`);
}
const counted = new Set(Object.values(parts).flat());
for (const name of scripts.keys()) if (!counted.has(name)) problems.push(`${name} is in no budget`);

for (const page of ["index.html", "vi/index.html", "docs/index.html", "vi/docs/index.html", "demo/index.html"]) {
  if (!files.includes(page)) problems.push(`${page} is missing`);
}
for (const file of files.filter((file) => /\.(js|css|html)$/.test(file))) {
  const text = read(file);
  // Links to other sites are fine; anything the browser would load is not.
  const loads = /(?:url\(|@import|\b(?:src|srcset)=|<link\b[^>]*\bhref=)\s*["']?(?:https?:)?\/\//;
  if (loads.test(text)) problems.push(`${file} loads from another host`);
  if (file.endsWith(".html") && /<script(?![^>]*\bsrc=)/.test(text)) problems.push(`${file} has an inline script`);
}

/** The sounds of the keys and the mouse, in KB. They are fetched at the first press, so no page or style may name them. */
const SOUNDS = 36;
const sounds = files.filter((file) => file.endsWith(".mp3"));
const heard = sounds.reduce((sum, file) => sum + readFileSync(join(dist, file)).length, 0) / 1024;
console.log(`Sounds: ${heard.toFixed(1)} KB of ${SOUNDS} KB`);
if (!sounds.length || heard > SOUNDS) problems.push(`the sounds are missing or over ${SOUNDS} KB`);
for (const file of files.filter((file) => /\.(css|html)$/.test(file))) if (read(file).includes(".mp3")) problems.push(`${file} loads a sound at once`);

for (const problem of problems) console.error(`error: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
