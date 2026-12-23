/** Fails the build if the page breaks its size budget or the server's CSP. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET = 200 * 1024;
const dist = join(import.meta.dirname, "../dist");
const read = (path) => readFileSync(join(dist, path));
const problems = [];

const html = read("index.html").toString();
const tags = html.match(/<(script|link)\b[^>]*>/g) ?? [];
if (tags.some((tag) => tag.startsWith("<script") && !tag.includes(" src="))) {
  problems.push("index.html has an inline script, which the CSP blocks");
}

const initial = tags
  .filter((tag) => tag.startsWith("<script") || tag.includes("modulepreload"))
  .map((tag) => /(?:src|href)="\/([^"]+)"/.exec(tag)?.[1])
  .filter(Boolean);
if (initial.length === 0) problems.push("index.html loads no script");
const size = initial.reduce((sum, path) => sum + gzipSync(read(path)).length, 0);
if (size > BUDGET) problems.push(`initial JS is over ${BUDGET / 1024} KB gzipped`);

for (const entry of readdirSync(dist, { recursive: true })) {
  if (!/\.(js|css|html)$/.test(entry)) continue;
  const text = read(entry).toString();
  if (text.includes("skyhand-demo")) problems.push(`${entry} contains the demo`);
  if (/(?:url\(|@import|(?:src|href)=)\s*["']?(?:https?:)?\/\//.test(text)) {
    problems.push(`${entry} refers to another host`);
  }
  if (/url\(["']?data:/.test(text)) problems.push(`${entry} has a data: URL`);
}

console.log(`initial JS: ${(size / 1024).toFixed(1)} KB gzipped of ${BUDGET / 1024} KB`);
for (const problem of problems) console.error(`error: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
