/** The first page: the 3D sea, and the ring that three steps close. */
import { moving, reduced } from "./common";

const hero = document.querySelector<HTMLElement>(".hero")!;
// The ring is about to draw itself, so do not show it whole.
if (!reduced.matches && "WebGLRenderingContext" in window) hero.classList.add("waiting");
moving(() => import("../motion-home").then(({ scenes }) => scenes()), () => hero.classList.remove("waiting"));
