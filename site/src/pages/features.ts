/** The orb, the cards with their objects, and the keyboard to try. */
import { type OrbMode, OrbPainter } from "../../../web/src/lib/orb";
import { moving, reduced } from "./common";

const MOVE_MS = 4500; // then the art rests, so nothing on the page moves for ever

/** Calls `resize` when the canvas has a new size, and `seen` when it scrolls in or out. */
function watch(canvas: HTMLCanvasElement, resize: () => void, seen: (visible: boolean) => void) {
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((entries) => seen(entries.at(-1)!.isIntersecting)).observe(canvas);
}

/** Draws the app's own orb, and returns a way to change its state. */
function orb(canvas: HTMLCanvasElement): (mode: OrbMode) => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const painter = new OrbPainter();
  let mode = canvas.dataset.orb as OrbMode;
  let size = 0;
  let request = 0;
  painter.settle(mode);

  const move = () => {
    cancelAnimationFrame(request);
    if (reduced.matches) {
      painter.settle(mode);
      painter.draw(ctx, size);
      return;
    }
    const start = performance.now();
    let last = start;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const fade = Math.max(0, 1 - elapsed / MOVE_MS); // slows to a stop
      const level = mode === "speaking" ? 0.13 * (1 + Math.sin(elapsed / 130)) : 0.03;
      const step = Math.min(Math.max(0, now - last), 50) / 1000;
      painter.step(mode, level * fade, step * Math.sqrt(fade));
      last = now;
      painter.draw(ctx, size);
      if (fade > 0) request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
  };

  watch(
    canvas,
    () => {
      size = canvas.clientWidth;
      const scale = Math.min(devicePixelRatio || 1, 2);
      canvas.width = canvas.height = Math.round(size * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      painter.draw(ctx, size); // resizing cleared it
    },
    (visible) => (visible ? move() : cancelAnimationFrame(request)),
  );
  return (next) => {
    mode = next;
    move();
  };
}

const setters = new Map(
  [...document.querySelectorAll<HTMLCanvasElement>("canvas[data-orb]")].map((c) => [c.id, orb(c)]),
);

const states = document.querySelector<HTMLElement>("#states");
states?.addEventListener("change", ({ target }) => {
  if (!(target instanceof HTMLInputElement)) return;
  setters.get("orb")?.(target.value as OrbMode);
  states.dataset.state = target.value; // colours the sky
  const { text = "", word = "" } = target.dataset;
  states.querySelector("output")!.textContent = text;
  states.querySelector(".word")!.textContent = word;
});

moving(() => import("../motion-features").then(({ scenes }) => scenes()));

const keys = document.querySelector<HTMLElement>("[data-art=type]")!;
const near = new IntersectionObserver(
  (entries) => {
    if (!entries.at(-1)!.isIntersecting) return;
    near.disconnect();
    void Promise.all([import("../keys"), import("../sound")])
      .then(([{ start }, { clicks, sound }]) => {
        const play = sound(keys.querySelector(".mute")!);
        start(keys, play);
        clicks(keys.parentElement!.querySelector("[data-art=touch]")!, play);
      })
      .catch(() => {}); // the picture stays
  },
  { rootMargin: "700px" },
);
near.observe(keys);
