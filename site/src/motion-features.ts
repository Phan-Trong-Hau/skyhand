/** What moves with the three objects, on the first page. */
import gsap from "gsap";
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

export function cardScenes(): Scenes {
  const states = new Map((["see", "touch", "type"] as const).map((art) => [art, { turn: 0 }]));
  const wakers = new Map<CardArt, () => void>();
  objects(states, wakers);
  return () => {
    drift(".word", one("#states"), { xPercent: 9 }, { xPercent: -5 });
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
    return lean();
  };
}
