/** Builds one language's page. Runs at build time, in vite.config.ts. */
import { COPY, type Lang } from "./copy.ts";
import { type Hand, paths } from "./hand.ts";
import { icon, type IconName } from "./icons.ts";
import { KEYS } from "./keys.ts";

export const REPO = "https://github.com/Phan-Trong-Hau/skyhand";
const KEY_PAGE = "https://aistudio.google.com/apikey";

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; " +
  "frame-src 'self'; base-uri 'none'; form-action 'none'"; // the frame holds the demo

const COMMANDS = [
  `git clone ${REPO}.git\ncd skyhand\nmake setup`,
  null,
  "make doctor\nmake run",
  null,
  null,
  "curl -X POST http://127.0.0.1:8765/api/stop",
];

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

/** The logo's ring, which can draw itself: two halves, each uncovered by a turn. See style.css. */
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
const attribute = (value: object) => JSON.stringify(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;");

const each = <T>(items: readonly T[], render: (item: T, i: number) => string) =>
  items.map(render).join("");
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

const heading = (title: string, text: string, className = "") => `
  <div class="reveal ${className}">
    <h2 class="display-2">${title}</h2>
    <p class="mt-4 text-pretty text-[17px] text-ink-2">${text}</p>
  </div>`;

export function renderPage(lang: Lang): string {
  const t = COPY[lang];
  const root = lang === "en" ? "." : ".."; // English is the default, at the top
  const logo = `${root}/../assets/logo/skyhand.svg`;
  const language = (code: Lang, label: string, name: string) => {
    const current = code === lang;
    const href = code === lang ? "./" : code === "vi" ? "./vi/" : "../";
    return `<a href="${href}" lang="${code}" hreflang="${code}" aria-label="${label}, ${name}" ${current ? 'aria-current="page"' : ""}
      class="grid h-9 min-w-9 place-items-center rounded-full px-2 text-[13px] font-semibold text-ink-2 hover:text-ink aria-[current]:bg-raised aria-[current]:text-ink aria-[current]:shadow-control">${label}</a>`;
  };

  // The objects on the three cards, as pictures; src/gl/cards.ts brings them to life.
  const names = new Map(Object.entries(t.what.keys.names));
  const keyboard = `<p data-try hidden class="mt-2 text-pretty text-[14px] text-ink-2">${t.what.keys.note}</p>
          <div class="readout" data-try hidden><output aria-label="${t.what.keys.readout}" aria-live="off"></output><span class="hint" aria-hidden="true">${t.what.keys.hint}</span></div>
          <button type="button" class="mute press" data-try hidden aria-pressed="true" title="${t.what.keys.sound}">${icon("Volume2", "on size-5")}${icon("VolumeX", "off size-5")}<span class="sr-only">${t.what.keys.sound}</span></button>
          <a href="#more" class="past" data-try hidden>${t.what.keys.skip}</a>
          <div class="deck" data-try hidden><div class="keys" role="group" aria-label="${t.what.keys.label}" data-typed="${t.what.typed}">${each(KEYS, ({ id, half }) => `<button type="button" class="${half === 0.5 ? "" : half < 1 ? "wide" : "space"}"><span class="sr-only">${names.get(id) ?? id.toUpperCase()}</span></button>`)}</div></div>`;
  const small: IconName[] = ["MessageCircleMore", "Mic", "Eye", "History"];
  const guards: IconName[] = ["Hand", "Eye", "ShieldCheck", "OctagonX", "Hourglass"];
  const leaving: IconName[] = ["Mic", "Monitor", "MessageCircleMore"];
  const staying: IconName[] = ["History", "FileKey"];

  const scenelets = [
    `<q class="speech">${t.hero.heard}</q><span class="voice">${"<i></i>".repeat(9)}</span>`,
    `<span class="screenlet"><i></i><i></i><i></i></span><span class="finder"></span>`,
    `<span class="field"><i></i></span><span class="push">${icon("Check", "size-6")}</span>${POINTER}`,
  ];

  const list = (items: string[], name: (i: number) => IconName, color: string) =>
    `<ul class="mt-4 space-y-3">${each(
      items,
      (item, i) => `<li class="flex gap-3">${icon(name(i), `mt-[3px] size-[18px] shrink-0 ${color}`)}<span>${item}</span></li>`,
    )}</ul>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="${CSP}" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="referrer" content="no-referrer" />
  <title>${t.title}</title>
  <meta name="description" content="${t.description}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${t.title}" />
  <meta property="og:description" content="${t.description}" />
  <link rel="icon" type="image/svg+xml" href="${logo}" />
  <link rel="stylesheet" href="/src/style.css" />
  <script type="module" src="/src/main.ts"></script>
</head>
<body>
  <a href="#main" class="skip">${t.skip}</a>

  <header class="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-between gap-2 p-3 sm:p-4 lg:justify-center">
    <nav aria-label="${t.nav.label}" class="glass pointer-events-auto flex h-13 items-center gap-1 rounded-full p-1.5 pl-4">
      <a href="./" class="mr-2 flex items-center gap-2 rounded-full text-[16px] font-semibold tracking-[-.02em]">
        <img src="${logo}" alt="" width="24" height="24" />skyhand
      </a>
      ${each(t.nav.items, ([id, label]) => `<a href="#${id}" class="flex h-10 items-center rounded-full px-3 text-[14px] font-medium text-ink-2 hover:text-ink max-md:hidden">${label}</a>`)}
      <a href="${REPO}" class="press ml-1 flex h-10 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas">GitHub</a>
    </nav>
    <nav aria-label="${t.nav.language}" class="glass pointer-events-auto flex h-13 items-center rounded-full p-2 lg:absolute lg:right-4">
      ${language("en", "EN", "English")}${language("vi", "VI", "Tiếng Việt")}
    </nav>
  </header>

  <main id="main" tabindex="-1">
    <section class="hero">
      ${heroStill()}
      <canvas id="hero" aria-hidden="true"></canvas>
      <div class="hero-copy">
        <h1 class="display-1">${each(t.hero.title, (line) => `<span class="block">${line}</span>`)}</h1>
        <p class="mt-5 max-w-[500px] text-pretty text-[17px] text-ink-2 max-lg:mx-auto sm:text-[19px]">${t.hero.text}</p>
        <div class="mt-8 flex flex-wrap gap-3 max-lg:justify-center">
          <a href="#install" class="button bg-primary text-primary-on">${t.hero.install}</a>
          <a href="${REPO}" class="button bg-control text-ink">${t.hero.github}${icon("ArrowUpRight", "size-4")}</a>
        </div>
        <p class="mt-4 text-[14px] text-ink-2">${t.hero.note}</p>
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

    <section id="demo" class="pt-[clamp(32px,5vw,64px)]">
      ${heading(t.demo.title, t.demo.text, "mx-auto max-w-[720px] px-5 text-center")}
      <div class="scene scene-dawn mt-12">
        ${handArt(RISING, 1400, 900, 12)}
        <p class="mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center text-[14px] text-ink-2"><span class="rounded-full bg-primary px-3 py-1 text-[13px] font-semibold text-primary-on">${t.demo.badge}</span><span class="text-pretty">${t.demo.note}</span></p>
        <div class="play">
          <div class="play-still window mx-auto w-full max-w-[360px] sm:max-w-[1040px]">
            ${shot("session-w", t.demo.alt, [1120, 700], "session-n")}
          </div>
          <div class="sim" hidden data-lang="${lang}" data-src="${root}/demo/index.html?lang=${lang}" data-copy="${attribute({ moments: t.demo.moments, screen: t.demo.screen })}">
            <div class="sim-side">
              <div role="group" aria-label="${t.demo.pick}" class="flex flex-wrap gap-2">
                ${each(Object.entries(t.demo.jobs), ([job, label]) => `<button type="button" data-job="${job}" class="press sim-job">${label}</button>`)}
              </div>
              <div class="sim-screen window"><canvas role="img" aria-label="${t.demo.screen.none}"></canvas><button type="button" class="sim-stop press" hidden><span aria-hidden="true">STOP</span><span class="sr-only">${t.demo.stop}</span></button></div>
              <p class="sim-says" role="status">${t.demo.moments.ready}</p>
            </div>
            <div class="sim-app window"><iframe title="${t.demo.frame}" allow="microphone 'none'; display-capture 'none'; camera 'none'"></iframe></div>
          </div>
        </div>
      </div>
    </section>

    <section class="pt-4">
      <div id="states" data-state="listening" class="scene scene-state">
        <p class="word" aria-hidden="true">${t.states.items[0]![1]}</p>
        <div class="relative mx-auto grid max-w-[1080px] items-center gap-x-12 gap-y-4 md:grid-cols-2">
          ${heading(t.states.title, t.states.text)}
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

    <section id="what" class="section">
      ${heading(t.what.title, t.what.text, "max-w-[620px]")}
      <ul id="cards" class="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        ${each(t.what.cards, ([title, text], i) => `<li class="reveal card" data-art="${ART[i]}">
          <div class="art" aria-hidden="true"><img src="/src/img/card-${ART[i]}.webp" alt="" width="360" height="330" loading="lazy" decoding="async" /><canvas></canvas></div>
          <h3 class="text-[20px] font-semibold tracking-[-.016em]">${title}</h3>
          <p class="mt-1.5 text-pretty text-ink-2">${text}</p>
          ${ART[i] === "type" ? keyboard : ""}
        </li>`)}
      </ul>
      <ul id="more" class="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        ${each(t.what.more, ([title, text], i) => `<li class="reveal">
          ${icon(pick(small, i), "size-6 text-accent-ink")}
          <h3 class="mt-3 font-semibold">${title}</h3>
          <p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p>
        </li>`)}
      </ul>
    </section>

    <section id="safety" class="section">
      <div class="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div class="tilt mx-auto w-full max-w-[480px]"><span class="halo" aria-hidden="true"></span><div class="sheet-shot">${shot("approve", t.safety.alt, [460, 362])}</div></div>
        <div>
          ${heading(t.safety.title, t.safety.text)}
          <ul class="mt-8 space-y-6">
            ${each(t.safety.points, ([title, text], i) => `<li class="reveal flex gap-4">
              <span class="grid size-11 shrink-0 place-items-center rounded-[13px] bg-amber text-amber-on">${icon(pick(guards, i), "size-[22px]")}</span>
              <div><h3 class="font-semibold">${title}</h3><p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p></div>
            </li>`)}
          </ul>
        </div>
      </div>
      <div class="mt-16 grid gap-4 md:grid-cols-2">
        <div class="reveal panel p-6 sm:p-8">
          <h3 class="text-[20px] font-semibold tracking-[-.016em]">${t.safety.asked.title}</h3>
          ${list(t.safety.asked.items, () => "ShieldCheck", "text-ok-ink")}
        </div>
        <div class="reveal panel p-6 sm:p-8">
          <h3 class="text-[20px] font-semibold tracking-[-.016em]">${t.safety.open.title}</h3>
          ${list(t.safety.open.items, () => "ShieldAlert", "text-amber-ink")}
          <p class="mt-5 text-pretty rounded-2xl bg-amber-soft px-4 py-3 text-[15px] text-amber-ink">${t.safety.open.note}</p>
        </div>
      </div>
    </section>

    <section id="privacy">
      <div class="scene scene-night">
        ${handArt(RISING, 1400, 900, 9)}
        <div class="relative mx-auto max-w-[1080px]">
          <h2 class="display-1 reveal max-w-[900px] text-balance">${t.privacy.title}</h2>
          <p class="reveal mt-6 max-w-[620px] text-pretty text-[17px] text-ink-2 sm:text-[19px]">${t.privacy.text}</p>
          <div class="mt-14 grid gap-4 md:grid-cols-2">
            ${each([t.privacy.out, t.privacy.kept], ({ title, items, note }, i) => `<div class="reveal glass rounded-[28px] p-6 sm:p-8">
              <h3 class="text-[20px] font-semibold tracking-[-.016em]">${title}</h3>
              ${list(items, (n) => pick(i ? staying : leaving, n), "text-accent-ink")}
              <p class="mt-5 text-pretty text-[15px] text-ink-2">${note}</p>
            </div>`)}
          </div>
          <div class="reveal window mx-auto mt-4 max-sm:hidden">${shot("history", t.privacy.alt, [920, 552], undefined, true)}</div>
        </div>
      </div>
    </section>

    <section id="install" class="section">
      ${heading(t.install.title, t.install.text, "mx-auto max-w-[620px] text-center")}
      <div class="mt-12 grid items-start gap-4 lg:grid-cols-[1fr_1.9fr]">
        <div class="reveal panel p-6 sm:p-8">
          <p class="inline-flex h-7 items-center rounded-full bg-amber-soft px-3 text-[13px] font-semibold text-amber-ink">${t.install.soon}</p>
          <ul class="mt-5 space-y-2 text-[20px] font-semibold tracking-[-.016em]">
            ${each(t.install.packages, (name) => `<li>${name}</li>`)}
          </ul>
          <a href="${REPO}/releases" class="link mt-6">${t.install.follow}${icon("ArrowUpRight", "size-4 shrink-0")}</a>
        </div>
        <div class="reveal panel min-w-0 p-6 sm:p-8">
          <h3 class="text-[20px] font-semibold tracking-[-.016em]">${t.install.source}</h3>
          <p class="mt-1 text-[15px] text-ink-2">${t.install.needs}</p>
          <ol class="mt-7 space-y-7">
            ${each(t.install.steps, ([title, text], i) => `<li class="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
              <span class="grid size-8 place-items-center rounded-full bg-primary text-[14px] font-semibold text-primary-on" aria-hidden="true">${i + 1}</span>
              <div class="pt-1">
                <h4 class="font-semibold">${title}</h4>
                <p class="mt-1 text-pretty text-[15px] text-ink-2">${text}</p>
                ${i === 3 ? `<a href="${KEY_PAGE}" class="link mt-2">${t.install.key}${icon("ArrowUpRight", "size-4 shrink-0")}</a>` : ""}
                ${COMMANDS[i] ? `<div class="code"><pre tabindex="0" role="group" aria-label="${t.install.command} ${i + 1}"><code>${COMMANDS[i]}</code></pre><button type="button" hidden data-copied="${t.install.copied}"><span>${t.install.copy}</span><span class="sr-only"> ${t.install.command} ${i + 1}</span></button></div>` : ""}
              </div>
            </li>`)}
          </ol>
        </div>
      </div>
    </section>

    <section id="limits" class="section">
      ${heading(t.limits.title, t.limits.text, "max-w-[620px]")}
      <dl class="mt-10 grid gap-x-12 md:grid-cols-2">
        ${each(t.limits.items, ([title, text]) => `<div class="border-t border-hairline py-5"><dt class="font-semibold">${title}</dt><dd class="mt-1 text-pretty text-[15px] text-ink-2">${text}</dd></div>`)}
      </dl>
    </section>
    <p id="copied" role="status" class="sr-only"></p>
  </main>

  <footer class="mx-auto flex max-w-[1144px] flex-wrap items-start justify-between gap-x-10 gap-y-6 px-5 pb-12 pt-8 text-[14px] text-ink-2 sm:px-8">
    <div>
      <p class="flex items-center gap-2 text-[16px] font-semibold tracking-[-.02em] text-ink"><img src="${logo}" alt="" width="24" height="24" />skyhand</p>
      <p class="mt-2">${t.footer.line}</p>
      <p>${t.footer.apart}</p>
    </div>
    <ul class="flex flex-wrap gap-x-6">
      ${each([[REPO, t.footer.source], [`${REPO}/issues`, t.footer.issues], ["#limits", t.footer.limits]], ([href, label]) => `<li><a href="${href}" class="flex min-h-9 items-center hover:text-ink">${label}</a></li>`)}
    </ul>
  </footer>
  <p class="wordmark" aria-hidden="true"><span data-wordmark>skyhand</span></p>
</body>
</html>
`;
}
