/**
 * What works at once: the orb, the copy buttons, and fetching the rest when the page has been
 * painted. The page reads the same without any of this.
 */
import { type OrbMode, OrbPainter } from "../../web/src/lib/orb";
import { glow } from "./glow";

const MOVE_MS = 4500; // then the art rests, so nothing on the page moves for ever

const reduced = matchMedia("(prefers-reduced-motion: reduce)");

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

glow(document.querySelector<HTMLElement>(".wordmark")!, reduced);

const announcement = document.querySelector("#copied")!;
for (const button of document.querySelectorAll<HTMLButtonElement>(".code button")) {
  const visible = button.querySelector("span")!; // the rest is the step, for screen readers
  const label = visible.textContent;
  button.hidden = !navigator.clipboard;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.parentElement?.querySelector("code")?.textContent ?? "");
    } catch {
      return; // refused: the text can still be selected
    }
    visible.textContent = announcement.textContent = button.dataset.copied ?? label;
    setTimeout(() => {
      visible.textContent = label;
      announcement.textContent = "";
    }, 2000);
  });
}

/** After the first paint, and when the browser has a moment. */
const later = (act: () => void) => {
  const idle = window.requestIdleCallback ?? ((done: () => void) => setTimeout(done, 60));
  requestAnimationFrame(() => requestAnimationFrame(() => idle(act, { timeout: 600 })));
};

const still = document.querySelector<HTMLElement>(".hero")!;
if (!reduced.matches && "WebGLRenderingContext" in window) {
  still.classList.add("waiting"); // the ring is about to draw itself, so do not show it whole
  later(() => {
    import("./motion").then(({ move }) => move()).catch(() => still.classList.remove("waiting"));
  });
}

// Pictures wait for the reader to come near, but not for ever: the page may be printed, or saved whole.
addEventListener("load", () => later(() => {
  for (const image of document.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) image.loading = "eager";
}));

const keys = document.querySelector<HTMLElement>("[data-art=type]")!;
const near = new IntersectionObserver(
  (entries) => {
    if (!entries.at(-1)!.isIntersecting) return;
    near.disconnect();
    void Promise.all([import("./keys"), import("./sound")])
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

const demo = document.querySelector<HTMLElement>(".sim")!;
demo.hidden = false; // out of sight until it runs, but its place is kept
new IntersectionObserver(
  (entries, observer) => {
    if (!entries.at(-1)!.isIntersecting) return;
    observer.disconnect();
    later(() => void import("./demo").then(({ open }) => open(demo)).catch(() => {})); // the picture stays
  },
  { rootMargin: "900px" },
).observe(demo.parentElement!);
