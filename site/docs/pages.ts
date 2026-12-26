/** Reads the pages, one Markdown file each in en/ and vi/. See README.md. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Lang } from "../src/copy.ts";
import { type Group, GROUPS } from "./words.ts";

export interface Page {
  name: string; // of the file; "index" is the first page
  title: string;
  description: string;
  group: Group;
  order: number; // in its group
  was: string[]; // anchors from when the documentation was one page
  body: string;
}

const HEAD = /^---\n(.*?)\n---\n(.*)$/s;

export function parse(name: string, text: string): Page {
  const [, head, body] = HEAD.exec(text) ?? [];
  if (head === undefined) throw new Error(`docs: ${name}.md has no head`);
  const fields = Object.fromEntries(
    head.split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]),
  );
  const { title, description, group, order, was } = fields;
  if (!title || !description || !GROUPS.includes(group as Group) || !Number(order)) {
    throw new Error(`docs: ${name}.md needs a title, a description, a group and an order`);
  }
  return { name, title, description, group: group as Group, order: Number(order), was: was?.split(" ") ?? [], body: body! };
}

/** In the order of the sidebar. Read each time, so that the dev server shows what was just written. */
export function readPages(lang: Lang): Page[] {
  const folder = join(import.meta.dirname, lang);
  return readdirSync(folder)
    .filter((file) => file.endsWith(".md"))
    .map((file) => parse(file.slice(0, -3), readFileSync(join(folder, file), "utf8")))
    .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.order - b.order);
}

/** Where a page is, under its language's top. */
export const pathOf = (name: string) => (name === "index" ? "docs/" : `docs/${name}/`);

/** The way from one page to another. */
export function wayTo(from: string, to: string): string {
  if (from === to) return "./";
  return `${from === "index" ? "./" : "../"}${to === "index" ? "" : `${to}/`}`;
}
