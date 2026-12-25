/** Everything that moves with the scroll on every page. Loaded after the first paint. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const MOVES = "screen and (prefers-reduced-motion: no-preference)";
export const all = <E extends HTMLElement>(selector: string) => gsap.utils.toArray<E>(selector);
export const one = <E extends Element>(selector: string) => document.querySelector<E>(selector)!;

/** Whether it is still below the window, so that it can be put out of its place unseen. */
export const isBelow = (element: Element) => element.getBoundingClientRect().top > innerHeight * 0.96;

/** A page's own. Set up at the reader's first move; returns how to undo it. */
export type Scenes = (tall: boolean, wide: boolean) => () => void;

/** Things come up as they come in; those already seen are left alone. */
function reveals() {
  const below = all(".reveal").filter(isBelow);
  gsap.set(below, { opacity: 0, y: 40 });
  ScrollTrigger.batch(below, {
    start: "top 90%",
    once: true,
    onEnter: (elements) =>
      gsap.to(elements, { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", stagger: 0.09, overwrite: true, clearProps: "opacity,transform" }),
  });
}

/** Moves with the scroll while its trigger crosses the window; from its place, if it is already there. */
export function drift(target: gsap.TweenTarget, trigger: Element, from: gsap.TweenVars, to: gsap.TweenVars, end = "bottom top") {
  const scrollTrigger = isBelow(trigger) ? { trigger, start: "top bottom", end } : { trigger, start: 0, end: "bottom top" };
  gsap.fromTo(target, isBelow(trigger) ? from : {}, { ...to, ease: "none", scrollTrigger: { ...scrollTrigger, scrub: 0.6 } });
}

/** Leans back until it has come in; one that is there from the start leans back as it goes. */
function tilt(target: string, trigger: string, leaning: gsap.TweenVars, end: string) {
  const [element] = all(trigger);
  if (!element) return;
  const upright = { rotateX: 0, rotateY: 0, y: 0, scale: 1 };
  const [from, to] = isBelow(element) ? [leaning, upright] : [upright, leaning];
  drift(target, element, from, { ...to, transformPerspective: 1500 }, end);
}

function depth() {
  for (const art of all("[data-drift]")) drift(art, art.parentElement!, { yPercent: -5 }, { yPercent: 5 });
  drift("[data-wordmark]", one(".wordmark"), { yPercent: 55 }, { yPercent: 0 }, "bottom bottom");
  // Not as it leaves: it is there to be used.
  if (all(".play").some(isBelow)) tilt(".play", ".play", { rotateX: 13, scale: 0.93 }, "top 35%");
  // Flat: turned in 3D, its rounded edge and shadow broke into a jagged curve.
  tilt(".sheet-shot", ".tilt", { y: 48, scale: 0.95 }, "center center");
}

/**
 * Sets the scroll up at the reader's first move, not before: until then, and so in a picture of the
 * whole page or in print, everything is in its place and visible.
 */
function onFirstMove(act: () => void) {
  const events = ["pointermove", "pointerdown", "touchstart", "wheel", "keydown", "scroll"] as const;
  const go = () => {
    for (const name of events) removeEventListener(name, go, true);
    act();
  };
  if (scrollY > 0 || location.hash) go();
  else for (const name of events) addEventListener(name, go, { capture: true, passive: true });
}

/** Runs `act`, which may make the page longer, without moving what is being read. */
function inPlace(act: () => void) {
  const parts = [...document.querySelectorAll("main > section")];
  const read = parts.find((part) => part.getBoundingClientRect().bottom > 0);
  const before = read?.getBoundingClientRect().top ?? 0;
  act();
  const moved = (read?.getBoundingClientRect().top ?? 0) - before;
  if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: "instant" });
}

export function move(scenes?: Scenes) {
  onFirstMove(() =>
    inPlace(() => {
      gsap.matchMedia().add({ moves: MOVES, tall: "(min-height: 560px)", wide: "(min-width: 48rem)" }, ({ conditions }) => {
        if (!conditions!.moves) return;
        const undo = scenes?.(conditions!.tall!, conditions!.wide!); // first, as it may make the page longer
        depth();
        reveals();
        return undo;
      });
      ScrollTrigger.refresh();
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    }),
  );
}
