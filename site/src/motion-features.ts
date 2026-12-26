/** What moves with the three objects, on the first page. */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Card, CardArt } from "./gl/cards";
import { all, drift, isBelow, one, type Scenes } from "./motion";

/** The three objects, once their section comes near. */
function objects(states: Map<CardArt, { turn: number }>, wakers: Map<CardArt, () => void>) {
  const observer = new IntersectionObserver(
    async (entries) => {
      if (!entries.at(-1)!.isIntersecting) return;
      observer.disconnect();
      const { cards } = await import("./gl/cards");
      const found = all<HTMLElement>("#cards [data-art]").map((root): Card => {
        const art = root.dataset.art as CardArt;
        return { root, art, canvas: root.querySelector("canvas")!, state: states.get(art)! };
      });
      const wake = await cards(found).catch(() => false as const);
      if (wake) found.forEach(({ art }, i) => wakers.set(art, wake[i]!));
    },
    { rootMargin: "700px" },
  );
  observer.observe(one("#cards"));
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
 * The orb's states follow the scroll: with room for it the section stays while they pass, elsewhere they change as it
 * goes by. A tab that is chosen moves the page to its state, or where nothing stays, keeps it until the section is gone.
 */
function orbStates(stays: boolean): () => void {
  const section = one<HTMLElement>("#states");
  const tabs = [...section.querySelectorAll<HTMLInputElement>("input")];
  let chosen: number | null = null;
  const show = (progress: number) => {
    const now = Math.min(tabs.length - 1, Math.floor(progress * tabs.length));
    if (chosen === now && stays) chosen = null; // it is there
    const tab = tabs[now]!;
    if (chosen !== null || tab.checked) return;
    tab.checked = true;
    tab.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const free = () => void (chosen = null);
  let jump = () => {};
  if (stays) {
    section.classList.add("stays");
    const time = gsap.timeline({
      onUpdate: () => show(time.progress()),
      scrollTrigger: { trigger: section, start: "center center", end: "+=200%", pin: section.parentElement, scrub: 0.4, anticipatePin: 1, onLeave: free, onLeaveBack: free },
    });
    // The word goes by once for each state, and is out of sight as it changes.
    tabs.forEach((_, i) => {
      const last = i === tabs.length - 1;
      time.fromTo(".word", { xPercent: 5 }, { xPercent: -5, ease: "none", duration: 1, immediateRender: i === 0 }, i);
      if (i > 0) time.fromTo(".word", { opacity: 0 }, { opacity: 1, ease: "none", duration: 0.2, immediateRender: false }, i);
      if (!last) time.to(".word", { opacity: 0, ease: "none", duration: 0.2 }, i + 0.8);
    });
    jump = () => {
      const trigger = time.scrollTrigger!;
      const top = trigger.start + ((chosen! + 0.5) / tabs.length) * (trigger.end - trigger.start);
      const { isActive } = trigger;
      scrollTo({ top, behavior: isActive ? "instant" : "smooth" });
      if (!isActive) return;
      trigger.update();
      trigger.getTween()?.progress(1);
    };
  } else {
    drift(".word", section, { xPercent: 9 }, { xPercent: -5 });
    ScrollTrigger.create({ trigger: section, start: "center 80%", end: "center 20%", onUpdate: ({ progress }) => show(progress), onLeave: free, onLeaveBack: free });
  }
  const choose = ({ isTrusted, target }: Event) => {
    if (!isTrusted) return;
    chosen = tabs.indexOf(target as HTMLInputElement);
    jump();
  };
  section.addEventListener("change", choose);
  return () => {
    section.removeEventListener("change", choose);
    section.classList.remove("stays");
  };
}

export function cardScenes(): Scenes {
  const states = new Map((["see", "touch", "type"] as const).map((art) => [art, { turn: 0 }]));
  const wakers = new Map<CardArt, () => void>();
  objects(states, wakers);
  return (tall, wide) => {
    for (const [art, state] of states) {
      const trigger = one(`[data-art="${art}"]`);
      if (!isBelow(trigger)) continue; // it is being looked at
      gsap.fromTo(state, { turn: -1 }, {
        turn: 0,
        ease: "power1.out",
        onUpdate: () => wakers.get(art)?.(),
        scrollTrigger: { trigger, start: "top bottom", end: "center 45%", scrub: 0.8 },
      });
    }
    const undo = [orbStates(tall && wide), lean()]; // after the cards, which are above it
    return () => undo.forEach((act) => act());
  };
}
