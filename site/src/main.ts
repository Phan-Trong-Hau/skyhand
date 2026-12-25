/** The moving art and the copy buttons. The page reads the same without any of this. */
import { type OrbMode, OrbPainter } from "../../web/src/lib/orb";
import { at, REACHING, REACHING_TALL } from "./hand";

const MOVE_MS = 4500; // then the art rests, so nothing on the page moves for ever
const MAX_PIXELS = 1000; // the orb is soft, and the hero's is over 1500 px wide

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const smooth = (t: number) => t * t * (3 - 2 * t);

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
      const scale = Math.min(devicePixelRatio || 1, 2, MAX_PIXELS / size);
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

/** The hero's hand of light. It draws itself once, then gives way to the pointer. */
function hand(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const LINES = 11;
  const STEPS = 44;
  const REACH = 150;
  let width = 0;
  let height = 0;
  let request = 0;
  let last = 0;
  let age = 0; // ms it has been drawn for
  let push = 0;
  let pushing = 0; // what `push` moves towards
  let mouse = { x: 0, y: 0 };
  let phase = 0;

  const draw = () => {
    const dark = darkScheme.matches;
    const shape = width < 640 ? REACHING_TALL : REACHING;
    const drawn = reduced.matches ? 1 : smooth(Math.min(1, age / 2600));
    ctx.clearRect(0, 0, width, height);
    // Paper over the orb, ink for the index finger; past its edge, what shows on the sky.
    const light = ctx.createLinearGradient(0, 0, width, 0);
    const [paper, sumi] = ["243,237,226", "23,21,19"]; // as in docs/design/tokens.css
    const beyond = dark ? paper : sumi;
    light.addColorStop(0, `rgba(${paper},0)`);
    light.addColorStop(0.24, `rgba(${paper},.5)`);
    light.addColorStop(0.66, `rgba(${paper},.62)`);
    light.addColorStop(0.8, `rgba(${beyond},.45)`);
    light.addColorStop(1, `rgba(${beyond},.25)`);
    const index = ctx.createLinearGradient(0, 0, width, 0);
    index.addColorStop(0, `rgba(${sumi},0)`);
    index.addColorStop(0.3, `rgba(${sumi},.8)`);
    index.addColorStop(0.66, `rgba(${sumi},.8)`);
    index.addColorStop(0.8, `rgba(${beyond},.9)`);
    index.addColorStop(1, `rgba(${beyond},.95)`);
    ctx.lineWidth = 1.1;

    const place = (finger: number, side: number, t: number): [number, number] => {
      const [u, v] = at(shape, finger, side, t, phase);
      const x = u * width;
      const y = v * height;
      const dx = x - mouse.x;
      const dy = y - mouse.y;
      const near = push * Math.exp(-(dx * dx + dy * dy) / (REACH * REACH));
      return [x + near * dx * 0.35, y + near * (dy * 0.35 + side * 26)];
    };
    for (const finger of shape.fingers.keys()) {
      ctx.strokeStyle = finger === 1 ? index : light;
      for (let line = 0; line < LINES; line++) {
        const side = (line / (LINES - 1)) * 2 - 1;
        ctx.beginPath();
        for (let i = 0; i <= STEPS; i++) ctx.lineTo(...place(finger, side, (i / STEPS) * drawn));
        ctx.stroke();
      }
    }
    // The index finger ends in a pointer.
    const [x, y] = place(1, 0, drawn);
    ctx.save();
    ctx.translate(x - 4, y - 6);
    ctx.scale(1.5, 1.5);
    ctx.beginPath();
    for (const [px, py] of [[0, 0], [5.6, 16.4], [8.6, 9.8], [15.2, 6.8]] as const) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = `rgb(${paper})`;
    ctx.stroke();
    ctx.fillStyle = `rgb(${sumi})`;
    ctx.fill();
    ctx.restore();
  };

  const tick = (now: number) => {
    const step = Math.min(Math.max(0, now - last), 50);
    last = now;
    age += step;
    push += (pushing - push) * (1 - Math.exp(-step / 160));
    pushing *= Math.exp(-step / 700);
    const wind = Math.max(0, 1 - age / MOVE_MS) + push;
    phase += (step / 1000) * 0.5 * Math.min(1, wind);
    draw();
    if (age < MOVE_MS || pushing > 0.01 || push > 0.004) request = requestAnimationFrame(tick);
    else request = 0;
  };
  const run = () => {
    if (request || reduced.matches) return;
    last = performance.now();
    request = requestAnimationFrame(tick);
  };
  const rest = () => {
    cancelAnimationFrame(request);
    request = 0;
  };

  watch(
    canvas,
    () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw();
    },
    (visible) => (visible ? run() : rest()),
  );
  darkScheme.addEventListener("change", draw);
  reduced.addEventListener("change", () => {
    rest();
    draw();
  });
  canvas.parentElement?.addEventListener("pointermove", ({ clientX, clientY, pointerType }) => {
    if (pointerType !== "mouse" || reduced.matches) return;
    const box = canvas.getBoundingClientRect();
    mouse = { x: clientX - box.left, y: clientY - box.top };
    pushing = 1;
    run();
  });
}

for (const canvas of document.querySelectorAll<HTMLCanvasElement>("canvas[data-hand]")) hand(canvas);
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
