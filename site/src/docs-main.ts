/** The docs read the same without this: it copies commands, and marks the section being read. */
import { copyButtons } from "./copy-buttons";

copyButtons();

const links = new Map(
  [...document.querySelectorAll<HTMLAnchorElement>(".toc a")].map((link) => [link.hash.slice(1), link]),
);
const seen = new Set<string>();
const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) seen[isIntersecting ? "add" : "delete"](target.id);
    const current = [...links.keys()].find((id) => seen.has(id));
    if (!current) return; // between two sections: the last one stays marked
    for (const [id, link] of links) {
      if (id === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  },
  { rootMargin: "-100px 0px -70% 0px" }, // a band below the header
);
for (const section of document.querySelectorAll(".prose > section")) observer.observe(section);
