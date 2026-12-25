/** Builds one language's documentation. Runs at build time, in vite.config.ts. */
import { COPY, type Lang } from "./copy.ts";
import { type Block, DOCS } from "./docs-copy.ts";
import { codeBox, each, layout } from "./layout.ts";
import { downloads, RELEASE } from "./release.ts";

const list = (items: string[]) => each(items, (item) => `<li>${item}</li>`);

export function renderDocs(lang: Lang, release = RELEASE): string {
  const t = DOCS[lang](release !== null);
  const { commands } = downloads(release);
  const link = (id: string, title: string) => `<a href="#${id}">${title}</a>`;

  const render = (block: Block): string => {
    if (typeof block === "string") return `<p>${block}</p>`;
    if ("h" in block) return `<h3 id="${block.h[0]}">${link(...block.h)}</h3>`;
    if ("list" in block) return `<ul>${list(block.list)}</ul>`;
    if ("steps" in block) return `<ol>${list(block.steps)}</ol>`;
    if ("code" in block) return codeBox(commands[block.code], block.name, COPY[lang]);
    if ("note" in block) return `<p class="doc-note">${block.note}</p>`;
    const { head, rows } = block.table;
    return `<table><thead><tr>${each(head, (cell) => `<th scope="col">${cell}</th>`)}</tr></thead><tbody>${each(rows, ([first, ...rest]) => `<tr><th scope="row">${first}</th>${each(rest, (cell, i) => `<td data-head="${head[i + 1]}">${cell}</td>`)}</tr>`)}</tbody></table>`;
  };

  return layout({ lang, title: t.title, description: t.description, script: "docs-main.ts", docs: true }, `    <div class="docs">
      <nav aria-label="${t.contents}" class="toc">
        <p>${t.contents}</p>
        <ul>${each(t.sections, ({ id, title }) => `<li>${link(id, title)}</li>`)}</ul>
      </nav>
      <article class="prose">
        <h1 class="display-2">${t.heading}</h1>
        <p class="text-[17px] text-ink-2">${t.text}</p>
        ${each(t.sections, ({ id, title, blocks }) => `<section id="${id}"><h2>${link(id, title)}</h2>${each(blocks, render)}</section>`)}
      </article>
    </div>`);
}
