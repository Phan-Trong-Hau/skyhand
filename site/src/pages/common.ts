/** What every landing page does: the light in the name, pictures, and old links. The pages read the same without it. */
import { glow } from "../glow";
import type { Scenes } from "../motion";

export const reduced = matchMedia("(prefers-reduced-motion: reduce)");

// Installing was a part of the first page once: a link to it leads on to its own page.
const moved: Record<string, string> = JSON.parse(document.body.dataset.moved ?? "{}");
const follow = () => {
  const id = location.hash.slice(1);
  if (Object.hasOwn(moved, id)) location.replace(moved[id]!);
};
follow();
addEventListener("hashchange", follow);

glow(document.querySelector<HTMLElement>(".wordmark")!, reduced);

/** After the first paint, and when the browser has a moment. */
export const later = (act: () => void) => {
  const idle = window.requestIdleCallback ?? ((done: () => void) => setTimeout(done, 60));
  requestAnimationFrame(() => requestAnimationFrame(() => idle(act, { timeout: 600 })));
};

/** Has the page move with the scroll. `scenes` are the page's own; `failed` is told if it stays still. */
export function moving(scenes?: () => Promise<Scenes>, failed: () => void = () => {}) {
  if (reduced.matches || !("WebGLRenderingContext" in window)) return;
  later(() => {
    Promise.all([import("../motion"), scenes?.()]).then(([{ move }, own]) => move(own)).catch(failed);
  });
}

// Pictures wait for the reader to come near, but not for ever: the page may be printed, or saved whole.
addEventListener("load", () => later(() => {
  for (const image of document.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) image.loading = "eager";
}));
