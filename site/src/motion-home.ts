/** What moves on the first page only. */
import gsap from "gsap";
import type { HeroState } from "./gl/hero";
import { all, one, type Scenes } from "./motion";
import { cardScenes } from "./motion-features";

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

/** Starts the sea at once; the rest follows the scroll. */
export function scenes(): Scenes {
  const hero: HeroState = { drawn: 0, scroll: 0 };
  let wake = () => {};
  void stage(hero).then((found) => (wake = found));
  const features = cardScenes();
  return (tall, wide) => {
    const top = { trigger: ".hero", start: "top top", end: "bottom top" };
    gsap.to(hero, { scroll: 1, ease: "none", onUpdate: () => wake(), scrollTrigger: { ...top, scrub: 0.7 } });
    gsap.to(".hero-copy", { y: -90, opacity: 0, ease: "none", scrollTrigger: { ...top, end: "70% top", scrub: 0.3 } });
    const unpin = tall ? story() : undefined; // before what is below it, as it makes the page longer
    const settle = features(tall, wide);
    return () => {
      settle();
      unpin?.();
      hero.scroll = 0;
    };
  };
}
