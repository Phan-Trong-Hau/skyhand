/** The demo, in a frame of its own. */
import { later, moving } from "./common";

moving();

const demo = document.querySelector<HTMLElement>(".sim")!;
demo.hidden = false; // out of sight until it runs, but its place is kept
new IntersectionObserver(
  (entries, observer) => {
    if (!entries.at(-1)!.isIntersecting) return;
    observer.disconnect();
    later(() => void import("../demo").then(({ open }) => open(demo)).catch(() => {})); // the picture stays
  },
  { rootMargin: "900px" },
).observe(demo.parentElement!);
