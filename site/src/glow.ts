/** The light inside the large name at the page's end: it follows the pointer, a little behind. */
export interface Light {
  x: number;
  y: number;
  /** From 0, dark, to 1. */
  glow: number;
}

/** One frame nearer to `to`. True once it is there, so that the frames can stop. */
export function follow(light: Light, to: Light, seconds: number): boolean {
  const near = (from: number, end: number, pace: number) => end + (from - end) * Math.exp(-seconds * pace);
  light.x = near(light.x, to.x, 11);
  light.y = near(light.y, to.y, 11);
  light.glow = near(light.glow, to.glow, 6);
  const rests = Math.abs(light.x - to.x) + Math.abs(light.y - to.y) < 0.5 && Math.abs(light.glow - to.glow) < 0.005;
  if (rests) Object.assign(light, to);
  return rests;
}

export function glow(mark: HTMLElement, reduced: MediaQueryList) {
  const letters = mark.querySelector("span")!;
  const light: Light = { x: 0, y: 0, glow: 0 };
  const to: Light = { ...light };
  let request = 0;
  let last = 0;
  const show = () => {
    letters.style.setProperty("--x", `${light.x.toFixed(1)}px`);
    letters.style.setProperty("--y", `${light.y.toFixed(1)}px`);
    letters.style.setProperty("--glow", light.glow.toFixed(3));
  };
  const frame = (now: number) => {
    const rests = follow(light, to, Math.min(now - last, 50) / 1000);
    last = now;
    show();
    request = rests ? 0 : requestAnimationFrame(frame);
  };
  const go = () => {
    if (reduced.matches) {
      Object.assign(light, to);
      show();
    } else if (!request) {
      last = performance.now();
      request = requestAnimationFrame(frame);
    }
  };
  const move = ({ clientX, clientY }: PointerEvent) => {
    const box = letters.getBoundingClientRect(); // it drifts with the scroll
    Object.assign(to, { x: clientX - box.left, y: clientY - box.top, glow: 1 });
    if (light.glow === 0) Object.assign(light, { x: to.x, y: to.y }); // comes up where the pointer is
    go();
  };
  const leave = () => {
    to.glow = 0;
    go();
  };
  mark.addEventListener("pointerdown", move);
  mark.addEventListener("pointermove", move);
  // A finger leaves as it lifts, or when its drag becomes a scroll.
  for (const name of ["pointerleave", "pointercancel"] as const) mark.addEventListener(name, leave);
}
