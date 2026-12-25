/** The landing page's install section. The ways are radio buttons, so it needs no JavaScript: see style.css. */
import { COPY, type Lang } from "./copy.ts";
import { icon } from "./icons.ts";
import { codeBox, each, KEY_PAGE, link } from "./layout.ts";
import { type Command, downloads, REPO } from "./release.ts";

const WAYS = ["deb", "appImage", "source"] as const;

const COMMANDS: Record<(typeof WAYS)[number], Command[]> = {
  deb: ["deb", "doctorDeb"],
  appImage: ["appImage", "doctorAppImage"],
  source: ["source", "access", "run"],
};

export function installSection(lang: Lang, release: string | null): string {
  const copy = COPY[lang];
  const t = copy.install;
  const { commands, links } = downloads(release);
  const code = (command: Command, name: string) => codeBox(commands[command], name, copy);
  const docs = (id: string) => `./docs/${id}`;

  const step = (title: string, text: string, i: number, rest: string) => `<li class="install-step">
              <span aria-hidden="true">${i + 1}</span>
              <div>
                <h4 class="font-semibold">${title}</h4>
                <p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p>
                ${rest}
              </div>
            </li>`;

  const way = (id: (typeof WAYS)[number]) => {
    const { name, hint, steps } = t.ways[id];
    const [title, text] = links ? t.get.download : t.get.build;
    const buttons = links && id !== "source"
      ? `<div class="mt-3 flex flex-wrap gap-x-5 gap-y-2">${link(links[id], t.get.links[id])}${link(links.sums, t.get.links.sums)}</div>`
      : "";
    const first = id === "source" ? [] : [step(title!, text!, 0, buttons + code(links ? "verify" : "build", `${name}, ${title}`))];
    const rest = steps.map(([title, text], i) =>
      step(title!, text!, first.length + i, code(COMMANDS[id][i]!, `${name}, ${title}`)));
    return `<div class="way way-${id}">
          <h3 class="text-[20px] font-semibold tracking-[-.016em]">${name}</h3>
          <p class="mt-1 text-pretty text-[15px] text-ink-2">${hint}</p>
          <ol class="mt-7 space-y-7">
            ${[...first, ...rest].join("")}
          </ol>
        </div>`;
  };

  const status = release
    ? `<p><strong class="font-semibold">${t.out[0]} ${release}.</strong> ${t.out[1]}</p>`
    : `<p><strong class="font-semibold text-amber-ink">${t.none[0]}.</strong> ${t.none[1]}</p>`;
  const card = (title: string, text: string, rest: string) => `<li class="reveal panel min-w-0 p-6">
          <h4 class="font-semibold">${title}</h4>
          <p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p>
          ${rest}
        </li>`;
  const { key, level, stop, start } = t.next;

  return `<section id="install" class="section">
      <div class="reveal mx-auto max-w-[620px] text-center">
        <h2 class="display-2">${t.title}</h2>
        <p class="mt-4 text-pretty text-[17px] text-ink-2">${t.text}</p>
      </div>
      <div class="ways">
        <fieldset class="mx-auto mt-10 max-w-[560px]">
          <legend class="sr-only">${t.method}</legend>
          <div class="glass flex rounded-full p-1">
            ${each(WAYS, (id, i) => `<label class="segment"><input type="radio" name="way" id="way-${id}" class="sr-only" ${i ? "" : "checked"} />${t.ways[id].name}</label>`)}
          </div>
        </fieldset>
        <div class="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div class="reveal panel min-w-0 p-6 sm:p-8">
            ${each(WAYS, way)}
          </div>
          <div class="reveal grid gap-4 max-lg:order-first sm:max-lg:grid-cols-2">
            <div class="panel p-6 text-[15px]">${status}${link(`${REPO}/releases`, t.releases, "mt-3")}</div>
            <div class="panel p-6">
              <h3 class="font-semibold">${t.needsLabel}</h3>
              <ul class="mt-3 space-y-2 text-[15px] text-ink-2">${each(t.needs, (need) => `<li class="flex gap-2.5">${icon("Check", "mt-[3px] size-4 shrink-0 text-accent-ink")}<span>${need}</span></li>`)}</ul>
              <p class="mt-3 text-pretty text-[14px] text-ink-2">${t.tried}</p>
            </div>
          </div>
        </div>
        <h3 class="mt-14 text-[20px] font-semibold tracking-[-.016em]">${t.next.title}</h3>
        <ol class="mt-5 grid gap-4 md:grid-cols-2">
          ${card(key[0]!, key[1]!, link(KEY_PAGE, key[2]!, "mt-3"))}
          ${card(level[0]!, level[1]!, link(docs("permissions/"), level[2]!, "mt-3"))}
          ${card(stop[0]!, stop[1]!, `<div class="way way-deb">${code("stopDeb", `${t.ways.deb.name}, ${stop[0]}`)}</div><div class="way way-appImage way-source">${code("stopOther", `${t.ways.appImage.name}, ${t.ways.source.name}, ${stop[0]}`)}</div>`)}
          ${card(start[0]!, start[1]!, `<p class="way way-source mt-2 text-pretty text-[15px] text-ink-2">${start[2]}</p>`)}
        </ol>
      </div>
      <h3 class="mt-14 text-[20px] font-semibold tracking-[-.016em]">${t.more.title}</h3>
      <ul class="mt-3 grid gap-x-8 md:grid-cols-3">
        ${each(t.more.links, ([id, title, text]) => `<li class="border-t border-hairline py-4">${link(docs(id!), title!)}<p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p></li>`)}
      </ul>
    </section>`;
}
