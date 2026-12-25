/** The demo: the app's own window in a frame, and the pretend desktop that it controls, drawn here. */
import { type Desktop, drawDesktop, EMPTY, HEIGHT, type Lang, paints, type Point, WIDTH } from "../../web/src/playground/desktop";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const PRESS_MS = 420;

/** Draws the desktop, with the pointer gliding to where it goes. */
function screen(canvas: HTMLCanvasElement, lang: Lang) {
  const ctx = canvas.getContext("2d")!;
  const paint = paints(canvas);
  let desktop = EMPTY;
  let from: Point = EMPTY.cursor;
  let start = 0;
  let glide = 0;
  let click = false;
  let request = 0;

  const draw = (now = performance.now()) => {
    const t = glide ? Math.min(1, (now - start) / glide) : 1;
    const eased = t * t * (3 - 2 * t);
    const cursor = from.map((v, i) => v + (desktop.cursor[i]! - v) * eased) as unknown as Point;
    const press = click && !reduced.matches ? Math.min(1, Math.max(0, (now - start - glide * 0.86) / PRESS_MS)) : 0;
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    drawDesktop(ctx, { ...desktop, cursor }, lang, paint, press);
    const moving = t < 1 || (click && press < 1 && !reduced.matches);
    request = moving ? requestAnimationFrame(draw) : 0;
    return cursor;
  };
  new ResizeObserver(() => {
    canvas.width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    canvas.height = Math.round((canvas.width * HEIGHT) / WIDTH);
    draw();
  }).observe(canvas);
  void document.fonts.load('600 16px "Inter Variable"').then(() => draw());

  return {
    show(next: Desktop, ms: number, pressing: boolean) {
      cancelAnimationFrame(request);
      if (ms) {
        from = desktop.cursor;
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
      const cursor = draw();
      cancelAnimationFrame(request);
      from = cursor;
      desktop = { ...desktop, cursor };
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
  };
  const frame = sim.querySelector("iframe")!;
  const canvas = sim.querySelector("canvas")!;
  const says = sim.querySelector(".sim-says")!;
  const stop = sim.querySelector<HTMLButtonElement>(".sim-stop")!;
  const show = screen(canvas, lang);
  const tell = (message: object) =>
    frame.contentWindow?.postMessage({ skyhand: true, ...message }, location.origin === "null" ? "*" : location.origin);

  addEventListener("message", ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || !data?.skyhand) return;
    if (data.ready) sim.parentElement!.classList.add("ready");
    if (data.moment in copy.moments) says.innerHTML = copy.moments[data.moment]!; // our own words, see copy.ts
    if (data.moment === "stopped") show.freeze();
    if (typeof data.armed === "boolean") {
      stop.hidden = !data.armed;
      sim.classList.toggle("armed", data.armed);
    }
    if (data.desktop) {
      show.show(data.desktop, data.glide, data.click);
      canvas.setAttribute("aria-label", copy.screen[data.desktop.app as Desktop["app"]]);
    }
  });
  for (const button of sim.querySelectorAll<HTMLButtonElement>("[data-job]")) {
    button.addEventListener("click", () => tell({ job: button.dataset.job }));
  }
  stop.addEventListener("click", () => tell({ stop: true }));
  // Esc stops it from this side too, as long as one is in the demo.
  sim.addEventListener("keydown", ({ key }) => key === "Escape" && tell({ stop: true }));
  frame.src = sim.dataset.src!;
}
