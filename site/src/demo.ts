/** The demo: the app's own window in a frame, and around it the pretend desktop that it controls, drawn here. */
import type { Caption } from "../../web/src/playground/session";
import { type Desktop, drawDesktop, EMPTY, HEIGHT, type Lang, paints, type Point, WIDTH } from "../../web/src/playground/desktop";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const PRESS_MS = 420;
const ALL = [0, 0, WIDTH, HEIGHT] as const;
/** On a narrow page the app's window is below the desktop, so its place on it is cut off. */
const RIGHT = [488, 0, WIDTH - 488, HEIGHT] as const;
/** The app's window is made smaller, down to this, before it gets less room. In CSS pixels it is as wide as on the desktop. */
const SMALLEST = 0.82;
const APP_WIDTH = 464;
const dark = matchMedia("(prefers-color-scheme: dark)");

/** Draws the desktop, with the pointer gliding to where it goes. */
function screen(canvas: HTMLCanvasElement, lang: Lang) {
  const ctx = canvas.getContext("2d")!;
  let paint = paints(canvas, dark.matches);
  let desktop = EMPTY;
  let from: Pick<Desktop, "cursor" | "scroll"> = EMPTY;
  let start = 0;
  let glide = 0;
  let click = false;
  let request = 0;

  const draw = (now = performance.now()) => {
    const t = glide ? Math.min(1, (now - start) / glide) : 1;
    const eased = t * t * (3 - 2 * t);
    const cursor = from.cursor.map((v, i) => v + (desktop.cursor[i]! - v) * eased) as unknown as Point;
    const press = click && !reduced.matches ? Math.min(1, Math.max(0, (now - start - glide * 0.86) / PRESS_MS)) : 0;
    const scroll = from.scroll + (desktop.scroll - from.scroll) * eased;
    const [x, y, width] = canvas.width / canvas.height < 1.3 ? RIGHT : ALL;
    const scale = canvas.width / width;
    ctx.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    drawDesktop(ctx, { ...desktop, cursor, scroll }, lang, paint, press);
    const moving = t < 1 || (click && press < 1 && !reduced.matches);
    request = moving ? requestAnimationFrame(draw) : 0;
    return { cursor, scroll };
  };
  new ResizeObserver(() => {
    canvas.width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    canvas.height = Math.round((canvas.width * canvas.clientHeight) / canvas.clientWidth);
    draw();
  }).observe(canvas);
  dark.addEventListener("change", () => {
    paint = paints(canvas, dark.matches);
    draw();
  });
  void document.fonts.load('600 16px "Inter Variable"').then(() => draw());

  return {
    show(next: Desktop, ms: number, pressing: boolean) {
      cancelAnimationFrame(request);
      if (ms) {
        from = desktop;
        start = performance.now();
        glide = reduced.matches ? 0 : ms;
        click = pressing;
      }
      desktop = next;
      draw();
    },
    /** STOP: the pointer stays where it is. */
    freeze() {
      cancelAnimationFrame(request);
      click = false;
      from = draw();
      cancelAnimationFrame(request);
      desktop = { ...desktop, ...from };
      glide = 0;
      draw();
    },
  };
}

export function open(sim: HTMLElement) {
  const lang = sim.dataset.lang as Lang;
  const copy = JSON.parse(sim.dataset.copy!) as {
    moments: Record<string, string>;
    screen: Record<Desktop["app"], string>;
    auto: string;
    play: string;
    pause: string;
  };
  const frame = sim.querySelector("iframe")!;
  const canvas = sim.querySelector("canvas")!;
  const app = sim.querySelector<HTMLElement>(".sim-app")!;
  const toggle = sim.querySelector<HTMLButtonElement>(".sim-play")!;
  const says = sim.querySelector(".sim-says")!;
  const stop = sim.querySelector<HTMLButtonElement>(".sim-stop")!;
  const show = screen(canvas, lang);
  const speaker = sim.querySelector<HTMLButtonElement>(".sim-speaker")!;
  const caption = sim.querySelector(".sim-caption")!;
  const answer = sim.querySelector<HTMLButtonElement>(".sim-answer")!;
  const tell = (message: object) =>
    frame.contentWindow?.postMessage({ skyhand: true, ...message }, location.origin === "null" ? "*" : location.origin);

  /** Whether it is to play by itself, and whether it has begun to. What it does then is not read out. */
  let wanted = !reduced.matches;
  let touring = false;
  let seen = false;
  const play = () => {
    toggle.classList.toggle("playing", wanted);
    toggle.lastElementChild!.textContent = wanted ? copy.pause : copy.play;
    if (wanted) {
      says.setAttribute("aria-live", "off");
      says.textContent = copy.auto;
    }
    if (wanted || touring) tell({ play: wanted && seen && !document.hidden });
  };
  toggle.addEventListener("click", () => {
    wanted = !wanted;
    play();
  });
  const watch = new IntersectionObserver(
    (entries) => {
      seen = entries.at(-1)!.isIntersecting;
      play();
    },
    { threshold: 0.35 },
  );
  document.addEventListener("visibilitychange", play);
  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = app;
    const zoom = Math.min(1, Math.max(SMALLEST, clientWidth / APP_WIDTH));
    frame.style.width = `${clientWidth / zoom}px`;
    frame.style.height = `${clientHeight / zoom}px`;
    frame.style.scale = `${zoom}`;
  }).observe(app);

  addEventListener("message", ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || !data?.skyhand) return;
    if (data.ready) {
      sim.parentElement!.classList.add("ready");
      watch.observe(sim.querySelector(".sim-screen")!);
    }
    if (data.tour) {
      touring = data.tour !== "off";
      sim.classList.toggle("held", data.tour === "held");
    }
    if (data.tour === "off") {
      wanted = false;
      says.setAttribute("aria-live", "polite");
      play();
    }
    if (data.moment in copy.moments && !touring && !wanted) says.innerHTML = copy.moments[data.moment]!; // our own words, see copy.ts
    if (data.moment === "stopped") show.freeze();
    if (data.moment) answer.hidden = touring || data.moment !== "approve" || !data.voice;
    if (data.caption !== undefined) {
      const { who, text, live } = (data.caption ?? {}) as Partial<Caption>;
      caption.classList.toggle("live", Boolean(live));
      caption.classList.toggle("gone", !who);
      if (who) caption.classList.toggle("mine", who === "user");
      if (text) caption.lastElementChild!.textContent = text;
    }
    if (typeof data.voices === "boolean") speaker.hidden = !data.voices;
    if (typeof data.speaker === "boolean") speaker.setAttribute("aria-pressed", String(data.speaker));
    if (typeof data.armed === "boolean") {
      stop.hidden = !data.armed;
      sim.classList.toggle("armed", data.armed);
    }
    if (data.desktop) {
      show.show(data.desktop, data.glide, data.click);
      canvas.setAttribute("aria-label", copy.screen[data.desktop.app as Desktop["app"]]);
    }
  });
  canvas.addEventListener("click", () => tell({ take: true }));
  stop.addEventListener("click", () => tell({ stop: true }));
  speaker.addEventListener("click", () => tell({ speaker: speaker.ariaPressed !== "true" }));
  answer.addEventListener("click", () => {
    answer.hidden = true;
    tell({ sayAllow: true });
  });
  // Esc stops it from this side too, as long as one is in the demo.
  sim.addEventListener("keydown", ({ key }) => key === "Escape" && tell({ stop: true }));
  frame.src = sim.dataset.src!;
}
