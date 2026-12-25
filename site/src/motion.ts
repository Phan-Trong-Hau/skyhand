/** Everything that moves with the scroll, and the 3D scenes. Loaded after the first paint. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Card, CardArt } from "./gl/cards";
import type { HeroState } from "./gl/hero";

gsap.registerPlugin(ScrollTrigger);

const MOVES = "screen and (prefers-reduced-motion: no-preference)";
const all = <E extends HTMLElement>(selector: string) => gsap.utils.toArray<E>(selector);
const one = <E extends Element>(selector: string) => document.querySelector<E>(selector)!;

/** The hero's 3D scene, or its picture where that cannot be. */
async function stage(state: HeroState): Promise<() => void> {
  const section = one<HTMLElement>(".hero");
  const canvas = one<HTMLCanvasElement>("#hero");
  try {
    const { hero } = await import("./gl/hero");
    const wake = await hero(canvas, state);
    if (!wake) return () => {};
    canvas.classList.add("live");
    gsap.to(state, { drawn: 1, duration: 2.6, delay: 0.25, ease: "power2.inOut", onUpdate: () => wake(1800) });
    return wake;
  } catch {
    return () => {};
  } finally {
    if (!canvas.classList.contains("live")) section.classList.remove("waiting");
  }
}

/** The three objects, once their section comes near. */
function objects(states: Map<CardArt, { turn: number }>, wakers: Map<CardArt, () => void>) {
  const list = one<HTMLElement>("#cards");
  const observer = new IntersectionObserver(
    async (entries) => {
      if (!entries.at(-1)!.isIntersecting) return;
      observer.disconnect();
      const { cards } = await import("./gl/cards");
      const found = all<HTMLElement>("#cards [data-art]").map((root): Card => {
        const art = root.dataset.art as CardArt;
        return { root, art, canvas: root.querySelector("canvas")!, state: states.get(art)! };
      });
      const wake = await cards(found, ["Esc", "Ctrl", "C", list.dataset.typed!]).catch(() => false as const);
      if (wake) found.forEach(({ art }, i) => wakers.set(art, wake[i]!));
    },
    { rootMargin: "700px" },
  );
  observer.observe(list);
}

/** Speak, look, act: the section stays while the ring closes round the three of them. */
function story(): () => void {
  const section = one<HTMLElement>("#story");
  section.classList.add("pinned");
  const steps = all("#story li.step");
  const time = gsap.timeline({
    defaults: { ease: "power2.out", duration: 0.35 },
    scrollTrigger: { trigger: section, start: "top top", end: "+=240%", pin: true, scrub: 0.5, anticipatePin: 1 },
  });
  time.fromTo("#story .whole .brush", { "--drawn": 0.04 }, { "--drawn": 1, ease: "none", duration: 3 }, 0);
  steps.forEach((step, i) => {
    const text = step.querySelector(".step-text");
    const art = step.querySelector(".scenelet");
    if (i > 0) {
      time.fromTo(text, { opacity: 0, y: 56 }, { opacity: 1, y: 0 }, i - 0.05);
      time.fromTo(art, { opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1 }, i - 0.05);
    }
    if (i < steps.length - 1) {
      time.to(text, { opacity: 0, y: -56, ease: "power2.in" }, i + 0.6);
      time.to(art, { opacity: 0, scale: 1.08, ease: "power2.in" }, i + 0.6);
    }
  });
  time.fromTo("#story .voice i", { scaleY: 0.25 }, { scaleY: 1, stagger: { each: 0.03, from: "center" }, duration: 0.3, ease: "sine.inOut" }, 0.02);
  time.fromTo("#story .screenlet i", { opacity: 0, y: 18 }, { opacity: 1, y: 0, stagger: 0.09, duration: 0.25 }, 1.05);
  time.fromTo("#story .finder", { scale: 1.35 }, { scale: 1, duration: 0.5 }, 1);
  time.fromTo("#story .field i", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: 0.4 }, 2.05);
  time.fromTo("#story .pointer", { x: 90, y: 80 }, { x: 0, y: 0, ease: "power2.inOut", duration: 0.45 }, 2.15);
  time.to("#story .push", { scale: 0.88, duration: 0.07, yoyo: true, repeat: 1, ease: "sine.inOut" }, 2.6);
  time.to({}, { duration: 0.25 }); // rests before it lets go
  return () => section.classList.remove("pinned");
}

/** Things come up as they come in; those already seen are left alone. */
function reveals() {
  const below = all(".reveal").filter((element) => element.getBoundingClientRect().top > innerHeight * 0.96);
  gsap.set(below, { opacity: 0, y: 40 });
  ScrollTrigger.batch(below, {
    start: "top 90%",
    once: true,
    onEnter: (elements) =>
      gsap.to(elements, { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", stagger: 0.09, overwrite: true, clearProps: "opacity,transform" }),
  });
}

/** Moves with the scroll while its trigger crosses the window. */
const drift = (target: gsap.TweenTarget, trigger: Element, from: gsap.TweenVars, to: gsap.TweenVars, end = "bottom top") =>
  gsap.fromTo(target, from, { ...to, ease: "none", scrollTrigger: { trigger, start: "top bottom", end, scrub: 0.6 } });

function depth() {
  for (const art of all("[data-drift]")) drift(art, art.parentElement!, { yPercent: -7, scale: 1.12 }, { yPercent: 7, scale: 1.12 });
  drift(".word", one("#states"), { xPercent: 9 }, { xPercent: -5 });
  drift("[data-wordmark]", one(".wordmark"), { yPercent: 55 }, { yPercent: 0 }, "bottom bottom");
  drift(".play", one(".play"), { rotateX: 13, scale: 0.93, transformPerspective: 1500 }, { rotateX: 0, scale: 1 }, "top 35%");
  drift(".sheet-shot", one(".tilt"), { rotateX: 16, rotateY: 20, scale: 0.9 }, { rotateX: 0, rotateY: 0, scale: 1 }, "center center");
}

/** The cards lean a little towards the pointer; what is on them does the rest. */
function lean() {
  const undo = all("#cards [data-art]").map((card) => {
    gsap.set(card, { transformPerspective: 1100 });
    const to = (rotateX: number, rotateY: number) =>
      gsap.to(card, { rotateX, rotateY, duration: 0.7, ease: "power3.out", overwrite: "auto" });
    const move = ({ clientX, clientY, pointerType }: PointerEvent) => {
      if (pointerType !== "mouse") return;
      const box = card.getBoundingClientRect();
      to((0.5 - (clientY - box.top) / box.height) * 7, ((clientX - box.left) / box.width - 0.5) * 9);
    };
    const leave = () => void to(0, 0);
    card.addEventListener("pointermove", move);
    card.addEventListener("pointerleave", leave);
    return () => {
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerleave", leave);
    };
  });
  return () => undo.forEach((act) => act());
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

export function move() {
  const hero: HeroState = { drawn: 0, scroll: 0 };
  let wakeHero = () => {};
  void stage(hero).then((wake) => (wakeHero = wake));
  const states = new Map((["see", "touch", "type"] as const).map((art) => [art, { turn: 0 }]));
  const wakers = new Map<CardArt, () => void>();
  objects(states, wakers);

  onFirstMove(() =>
    inPlace(() => {
      gsap.matchMedia().add({ moves: MOVES, tall: "(min-height: 560px)" }, ({ conditions }) => {
        if (!conditions!.moves) return;
        const top = { trigger: ".hero", start: "top top", end: "bottom top" };
        gsap.to(hero, { scroll: 1, ease: "none", onUpdate: () => wakeHero(), scrollTrigger: { ...top, scrub: 0.7 } });
        gsap.to(".hero-copy", { y: -90, opacity: 0, ease: "none", scrollTrigger: { ...top, end: "70% top", scrub: 0.3 } });
        const unpin = conditions!.tall ? story() : undefined;
        depth();
        reveals();
        for (const [art, state] of states) {
          const trigger = one(`[data-art="${art}"]`);
          gsap.fromTo(state, { turn: -1 }, {
            turn: 0,
            ease: "power1.out",
            onUpdate: () => wakers.get(art)?.(),
            scrollTrigger: { trigger, start: "top bottom", end: "center 45%", scrub: 0.8 },
          });
        }
        const upright = lean();
        return () => {
          unpin?.();
          upright();
          hero.scroll = 0;
        };
      });
      ScrollTrigger.refresh();
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    }),
  );
}
