/** What the landing pages show, as HTML. Runs at build time only: see page.ts. */
import { type Copy, COPY, type Lang } from "./copy.ts";
import { type Hand, paths } from "./hand.ts";
import { icon, type IconName } from "./icons.ts";
import { KEYS } from "./keys.ts";
import { each, link } from "./layout.ts";
import { REPO } from "./release.ts";

/** The current that runs behind two of the scenes. */
const RISING: Hand = {
  spread: 0.06,
  fingers: [
    [[-0.05, 0.62], [0.22, 0.3], [0.5, 0.86], [1.05, 0.5]],
    [[-0.05, 0.7], [0.26, 0.2], [0.56, 0.86], [1.05, 0.12]],
    [[-0.05, 0.78], [0.3, 0.32], [0.6, 0.94], [1.05, 0.26]],
    [[-0.05, 0.86], [0.32, 0.46], [0.62, 1], [1.05, 0.38]],
    [[-0.05, 0.94], [0.34, 0.6], [0.64, 1.08], [1.05, 0.66]],
  ],
};

/** The art is fixed for each shape, so ids and markup can be shared. */
function handArt(shape: Hand, width: number, height: number, lines: number) {
  const strokes = paths(shape, lines, width, height)
    .map((d, finger) => `<path d="${d}" class="${finger === 1 ? "index" : ""}" />`)
    .join("");
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" class="hand" data-drift>${strokes}</svg>`;
}

const POINTER = `<svg viewBox="-3 -3 36 40" class="pointer" aria-hidden="true"><path d="m0 0 11 33 6-13 13-6z" /></svg>`;

/** The logo's ring, which can draw itself: two halves, each uncovered by a turn. See css/home.css. */
const brush = (className = "") =>
  `<span class="brush ${className}" aria-hidden="true">${["", "left"].map((side) => `<span class="half ${side}"><span class="turn"><i></i></span></span>`).join("")}</span>`;

/** The hero as a picture: what is seen without WebGL, without JavaScript or with less motion. */
function heroStill() {
  const dark = "(prefers-color-scheme: dark)";
  const tall = "(max-width: 1023px)";
  return `<picture>
    <source media="${tall} and ${dark}" srcset="/src/img/hero-tall-dark.webp" />
    <source media="${tall}" srcset="/src/img/hero-tall-light.webp" />
    <source media="${dark}" srcset="/src/img/hero-wide-dark.webp" />
    <img src="/src/img/hero-wide-light.webp" alt="" width="1920" height="1080" fetchpriority="high" class="hero-still" />
  </picture>`;
}

const ART = ["see", "touch", "type"] as const;

/** JSON for a double-quoted attribute. */
export const attribute = (value: object) => JSON.stringify(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;");

const pick = <T>(items: readonly T[], i: number): T => items[i % items.length]!;

/**
 * A screenshot in the reader's colour scheme, with a tall one for phones if there is one.
 * On a `night` scene it is always the dark one.
 */
function shot(name: string, alt: string, [width, height]: [number, number], narrow?: string, night = false) {
  const dark = "(prefers-color-scheme: dark)";
  const phone = "(max-width: 639px)";
  const src = (file: string, theme: string) => `/src/img/${file}-${theme}.webp`;
  return `<picture>
    ${narrow ? `<source media="${phone} and ${dark}" srcset="${src(narrow, "dark")}" width="400" height="760" />
    <source media="${phone}" srcset="${src(narrow, "light")}" width="400" height="760" />` : ""}
    ${night ? "" : `<source media="${dark}" srcset="${src(name, "dark")}" />`}
    <img src="${src(name, night ? "dark" : "light")}" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async" class="block h-auto w-full" />
  </picture>`;
}

export const pageHead = (title: string, text = "") => `<div class="page-head">
      <h1 class="display-2">${title}</h1>
      ${text && `<p class="mt-4 text-pretty text-[17px] text-ink-2 sm:text-[19px]">${text}</p>`}
    </div>`;

const list = (items: string[], name: (i: number) => IconName, color: string) =>
  `<ul class="mt-4 space-y-3">${each(
    items,
    (item, i) => `<li class="flex gap-3">${icon(name(i), `mt-[3px] size-[18px] shrink-0 ${color}`)}<span>${item}</span></li>`,
  )}</ul>`;

/** Where the sections of the former single page are now. main.ts sends "#safety" there; the cards have the ids too. */
export const MOVED = {
  demo: "try/", states: "features/#states", what: "features/", cards: "features/", limits: "features/#limits",
  safety: "safety/", privacy: "privacy/", install: "install/",
};

export function home(lang: Lang): string {
  const t = COPY[lang];
  const scenelets = [
    `<q class="speech">${t.hero.heard}</q><span class="voice">${"<i></i>".repeat(9)}</span>`,
    `<span class="screenlet"><i></i><i></i><i></i></span><span class="finder"></span>`,
    `<span class="field"><i></i></span><span class="push">${icon("Check", "size-6")}</span>${POINTER}`,
  ];
  const ids = { try: "demo", features: "what", safety: "safety", privacy: "privacy", install: "install" };
  const card = (page: keyof typeof ids, className = "") => `<li id="${ids[page]}" class="reveal ${className}"><a href="./${page}/" class="panel more-card">
          <h3>${t.pages[page].nav}</h3><p>${t.more.items[page]}</p>${icon("ArrowRight", "size-5")}
        </a></li>`;
  return `<section class="hero">
      ${heroStill()}
      <canvas id="hero" aria-hidden="true"></canvas>
      <div class="hero-copy">
        <h1 class="display-1">${each(t.hero.title, (line) => `<span class="block">${line}</span>`)}</h1>
        <p class="mt-5 max-w-[500px] text-pretty text-[17px] text-ink-2 max-lg:mx-auto sm:text-[19px]">${t.hero.text}</p>
        <div class="mt-8 flex flex-wrap gap-3 max-lg:justify-center">
          <a href="./install/" class="button bg-primary text-primary-on">${t.hero.install}</a>
          <a href="${REPO}" class="button bg-control text-ink">${t.hero.github}${icon("ArrowUpRight", "size-4")}</a>
        </div>
      </div>
    </section>

    <section id="story" class="story">
      <div class="section">
        <h2 class="display-2 text-center">${t.story.title}</h2>
        <div class="steps">
          <div class="step whole" aria-hidden="true"><div class="step-art">${brush()}</div></div>
          <ol class="contents">
            ${each(t.story.steps, ([title, text], i) => `<li class="step">
              <div class="step-art" aria-hidden="true">${brush(`part-${i + 1}`)}<div class="scenelet">${scenelets[i]}</div></div>
              <div class="step-text"><h3>${title}</h3><p>${text}</p></div>
            </li>`)}
          </ol>
        </div>
      </div>
    </section>

    <section class="section">
      <h2 class="display-2 reveal text-center">${t.more.title}</h2>
      <ul class="mt-12 grid gap-4 md:grid-cols-6">
        ${card("try", "md:col-span-3")}
        ${card("features", "md:col-span-3")}
        ${card("safety", "md:col-span-2")}
        ${card("privacy", "md:col-span-2")}
        ${card("install", "md:col-span-2")}
      </ul>
    </section>`;
}

/** `root` is the way up to the site's top, where the demo's frame is. */
export function tryIt(lang: Lang, root: string): string {
  const t = COPY[lang].demo;
  return `<section>
      ${pageHead(t.title, t.text)}
      <div class="scene scene-dawn">
        ${handArt(RISING, 1400, 900, 12)}
        <p class="mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center text-[14px] text-ink-2"><span class="rounded-full bg-primary px-3 py-1 text-[13px] font-semibold text-primary-on">${t.badge}</span><span class="text-pretty">${t.note}</span></p>
        <div class="play">
          <div class="play-still window mx-auto w-full max-w-[360px] sm:max-w-[1040px]">
            ${shot("session-w", t.alt, [1120, 700], "session-n")}
          </div>
          <div class="sim" hidden data-lang="${lang}" data-src="${root}/demo/index.html?lang=${lang}" data-copy="${attribute({ moments: t.moments, screen: t.screen })}">
            <div class="sim-side">
              <div role="group" aria-label="${t.pick}" class="flex flex-wrap gap-2">
                ${each(Object.entries(t.jobs), ([job, label]) => `<button type="button" data-job="${job}" class="press sim-job">${label}</button>`)}
              </div>
              <div class="sim-screen window"><canvas role="img" aria-label="${t.screen.none}"></canvas><button type="button" class="sim-stop press" hidden><span aria-hidden="true">STOP</span><span class="sr-only">${t.stop}</span></button></div>
              <p class="sim-says" role="status">${t.moments.ready}</p>
            </div>
            <div class="sim-app window"><iframe title="${t.frame}" allow="microphone 'none'; display-capture 'none'; camera 'none'"></iframe></div>
          </div>
        </div>
      </div>
    </section>`;
}

/** The keyboard on the third card. The caps are drawn; src/keys.ts lays the buttons on them. */
function keyboard({ what }: Copy): string {
  const { keys } = what;
  const names = new Map(Object.entries(keys.names));
  return `<p data-try hidden class="mt-2 text-pretty text-[14px] text-ink-2">${keys.note}</p>
          <div class="readout" data-try hidden><output aria-label="${keys.readout}" aria-live="off"></output><span class="hint" aria-hidden="true">${keys.hint}</span></div>
          <button type="button" class="mute press" data-try hidden aria-pressed="true" title="${keys.sound}">${icon("Volume2", "on size-5")}${icon("VolumeX", "off size-5")}<span class="sr-only">${keys.sound}</span></button>
          <a href="#more" class="past" data-try hidden>${keys.skip}</a>
          <div class="deck" data-try hidden><div class="keys" role="group" aria-label="${keys.label}" data-typed="${what.typed}">${each(KEYS, ({ id, half }) => `<button type="button" class="${half === 0.5 ? "" : half < 1 ? "wide" : "space"}"><span class="sr-only">${names.get(id) ?? id.toUpperCase()}</span></button>`)}</div></div>`;
}

export function features(lang: Lang): string {
  const t = COPY[lang];
  const small: IconName[] = ["MessageCircleMore", "Mic", "Eye", "History"];
  return `<section id="what">
      ${pageHead(t.what.title)}
      <ul id="cards" class="section grid gap-4 pt-0! md:grid-cols-2 lg:grid-cols-3">
        ${each(t.what.cards, ([title, text], i) => `<li class="reveal card" data-art="${ART[i]}">
          <div class="art" aria-hidden="true"><img src="/src/img/card-${ART[i]}.webp" alt="" width="360" height="330" loading="lazy" decoding="async" /><canvas></canvas></div>
          <h2 class="text-[20px] font-semibold tracking-[-.016em]">${title}</h2>
          <p class="mt-1.5 text-pretty text-ink-2">${text}</p>
          ${ART[i] === "type" ? keyboard(t) : ""}
        </li>`)}
      </ul>
    </section>

    <section>
      <div id="states" data-state="listening" class="scene scene-state">
        <p class="word" aria-hidden="true">${t.states.items[0]![1]}</p>
        <div class="relative mx-auto grid max-w-[1080px] items-center gap-x-12 gap-y-4 md:grid-cols-2">
          <h2 class="display-2 reveal self-end">${t.states.title}</h2>
          <canvas data-orb="listening" id="orb" aria-hidden="true" class="mx-auto aspect-square w-full max-w-[520px] max-md:max-w-[320px] md:row-span-2"></canvas>
          <div class="max-w-[440px] self-start max-md:mx-auto max-md:w-full">
            <fieldset>
              <legend class="sr-only">${t.states.legend}</legend>
              <div class="glass flex rounded-full p-1">
                ${each(t.states.items, ([mode, label, text], i) => `<label class="segment"><input type="radio" name="state" id="state-${mode}" value="${mode}" data-word="${label}" data-text="${text}" class="sr-only" ${i ? "" : "checked"} />${label}</label>`)}
              </div>
            </fieldset>
            <output for="${each(t.states.items, ([mode]) => `state-${mode} `).trim()}" class="mt-4 block min-h-13 text-pretty text-[17px] font-medium max-md:text-center">${t.states.items[0]![2]}</output>
          </div>
        </div>
      </div>
    </section>

    <section id="more" class="section">
      <h2 class="display-2 reveal">${t.what.moreTitle}</h2>
      <ul class="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        ${each(t.what.more, ([title, text], i) => `<li class="reveal">
          ${icon(pick(small, i), "size-6 text-accent-ink")}
          <h3 class="mt-3 font-semibold">${title}</h3>
          <p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p>
        </li>`)}
      </ul>
    </section>

    <section id="limits" class="section pt-0!">
      <h2 class="display-2 reveal">${t.limits.title}</h2>
      <dl class="mt-10 grid gap-x-12 md:grid-cols-2">
        ${each(t.limits.items, ([title, text]) => `<div class="border-t border-hairline py-5"><dt class="font-semibold">${title}</dt><dd class="mt-1 text-pretty text-[15px] text-ink-2">${text}</dd></div>`)}
      </dl>
    </section>`;
}

export function safety(lang: Lang): string {
  const t = COPY[lang].safety;
  const guards: IconName[] = ["Hand", "Eye", "OctagonX", "Hourglass"];
  return `<section>
      ${pageHead(t.title, t.text)}
      <div class="section grid items-center gap-12 pt-0! lg:grid-cols-2 lg:gap-16">
        <div class="tilt mx-auto w-full max-w-[480px]"><span class="halo" aria-hidden="true"></span><div class="sheet-shot">${shot("approve", t.alt, [460, 362])}</div></div>
        <ul class="space-y-6">
          ${each(t.points, ([title, text], i) => `<li class="reveal flex gap-4">
            <span class="grid size-11 shrink-0 place-items-center rounded-[13px] bg-amber text-amber-on">${icon(pick(guards, i), "size-[22px]")}</span>
            <div><h2 class="font-semibold">${title}</h2><p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p></div>
          </li>`)}
        </ul>
      </div>
    </section>

    <section id="levels" class="section pt-0!">
      <h2 class="display-2 reveal">${t.levels.title}</h2>
      <ol class="mt-10 grid gap-4 md:grid-cols-3">
        ${each(t.levels.items, ([title, text]) => `<li class="reveal panel p-6"><h3 class="text-[20px] font-semibold tracking-[-.016em]">${title}</h3><p class="mt-2 text-pretty text-ink-2">${text}</p></li>`)}
      </ol>
      <p class="mt-6 text-pretty text-ink-2">${t.levels.note}</p>
      ${link("../docs/permissions/#asked", t.levels.link, "mt-2")}
      <div class="reveal panel mt-10 p-6 sm:p-8">
        <h3 class="text-[20px] font-semibold tracking-[-.016em]">${t.open.title}</h3>
        ${list(t.open.items, () => "ShieldAlert", "text-amber-ink")}
        <p class="mt-5 text-pretty rounded-2xl bg-amber-soft px-4 py-3 text-[15px] text-amber-ink">${t.open.note}</p>
      </div>
    </section>`;
}

export function privacy(lang: Lang): string {
  const t = COPY[lang].privacy;
  const leaving: IconName[] = ["Mic", "Monitor", "MessageCircleMore", "Eye"];
  const staying: IconName[] = ["History", "FileKey"];
  return `<section class="pt-24">
      <div class="scene scene-night">
        ${handArt(RISING, 1400, 900, 9)}
        <div class="relative mx-auto max-w-[1080px]">
          <h1 class="display-1 max-w-[900px] text-balance">${t.title}</h1>
          <p class="mt-6 max-w-[620px] text-pretty text-[17px] text-ink-2 sm:text-[19px]">${t.text}</p>
          <div class="mt-14 grid gap-4 md:grid-cols-2">
            ${each([t.out, t.kept], ({ title, items, note }, i) => `<div class="reveal glass rounded-[28px] p-6 sm:p-8">
              <h2 class="text-[20px] font-semibold tracking-[-.016em]">${title}</h2>
              ${list(items, (n) => pick(i ? staying : leaving, n), "text-accent-ink")}
              <p class="mt-5 text-pretty text-[15px] text-ink-2">${note}</p>
            </div>`)}
          </div>
          <div class="reveal window mx-auto mt-4 max-sm:hidden">${shot("history", t.alt, [920, 552], undefined, true)}</div>
        </div>
      </div>
    </section>`;
}
