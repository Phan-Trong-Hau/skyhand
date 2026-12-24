/** Fails the build if the site breaks its JS budget or loads anything from another host. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET = 60 * 1024;
const dist = join(import.meta.dirname, "../dist");
const files = readdirSync(dist, { recursive: true });
const problems = [];

const size = files
  .filter((file) => file.endsWith(".js"))
  .reduce((sum, file) => sum + gzipSync(readFileSync(join(dist, file))).length, 0);
if (size === 0) problems.push("no script was built");
if (size > BUDGET) problems.push(`JS is over ${BUDGET / 1024} KB gzipped`);

for (const page of ["index.html", "en/index.html"]) {
  if (!files.includes(page)) problems.push(`${page} is missing`);
}
for (const file of files.filter((file) => /\.(js|css|html)$/.test(file))) {
  const text = readFileSync(join(dist, file), "utf8");
  // Links to other sites are fine; anything the browser would load is not.
  const loads = /(?:url\(|@import|\b(?:src|srcset)=|<link\b[^>]*\bhref=)\s*["']?(?:https?:)?\/\//;
  if (loads.test(text)) problems.push(`${file} loads from another host`);
  if (/<script(?![^>]*\bsrc=)/.test(text)) problems.push(`${file} has an inline script`);
}

console.log(`JS: ${(size / 1024).toFixed(1)} KB gzipped of ${BUDGET / 1024} KB`);
for (const problem of problems) console.error(`error: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
