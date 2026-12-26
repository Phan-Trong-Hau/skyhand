# The documentation

Each page is one Markdown file, in English in `en/` and in Vietnamese in `vi/`. `install.md` becomes `/docs/install/`, and
plain Markdown at `/docs/install.md`; `index.md` is `/docs/`. To add a page, add a file of the same name to both folders: the
sidebar, the search, `llms.txt`, `llms-full.txt` and the build find it.

```md
---
title: Install
description: One sentence, for search engines, agents and the list of pages.
group: begin
order: 2
---

## A part of the page {#its-anchor}
```

- `group` is one of those in `words.ts`; `order` is the place in it.
- Every heading is a `##` with an anchor, the same in both languages. Keep anchors when you reword a heading.
- A box of code is a fence with a language and a name, such as ` ```sh Build `. Commands for users are in `../src/release.ts`: write `{{build}}`.
- `> Text` is a warning, on one line. Link to pages as `[text](install.md#deb)` and to files of the repository as `[text](../../../AGENTS.md)`.
- What is between `{{#released}}` and `{{/released}}`, each on a line of its own, shows once there is a release; `{{#unreleased}}` until then.
- `was` lists the page's anchors from when the documentation was one page. A new page has none.

| File | What it does |
| --- | --- |
| `pages.ts` | reads the pages |
| `markdown.ts` | page to HTML, and to plain Markdown |
| `render.ts`, `words.ts`, `docs.css` | the layout |
| `outputs.ts` | every file that is published |
| `main.ts`, `search.ts`, `../public/docs/theme.js` | the only scripts in the browser |

Claims must match the code. `test/` checks many of them, and that both languages have the same structure.
