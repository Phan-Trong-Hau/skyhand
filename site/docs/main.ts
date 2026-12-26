/** Search, copying and the theme. The pages read the same without this. */
import { type Entry, search } from "./search";

const one = <E extends Element>(selector: string) => document.querySelector<E>(selector)!;
const { docs = "./", moved = "{}" } = document.body.dataset;

// The documentation was one page once: a link to a part of it leads on to that part's own page.
const places: Record<string, string> = JSON.parse(moved);
const follow = () => {
  const id = location.hash.slice(1);
  if (Object.hasOwn(places, id)) location.replace(places[id]!);
};
follow();
addEventListener("hashchange", follow);

// Copying: a box of code, or the whole page as Markdown.
const copied = one<HTMLElement>("#copied");
function copier(button: HTMLButtonElement, label: Element, read: () => string | Promise<string>) {
  const before = label.textContent;
  button.hidden = !navigator.clipboard;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(await read());
    } catch {
      return; // refused, or not reached: the text can still be selected
    }
    label.textContent = copied.textContent = copied.dataset.copied!;
    setTimeout(() => {
      label.textContent = before;
      copied.textContent = "";
    }, 2000);
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  copier(button, button.querySelector("span")!, () => button.closest(".code")!.querySelector("code")!.textContent);
}
const page = one<HTMLButtonElement>("#copy-page");
copier(page, page, async () => {
  const response = await fetch(one<HTMLLinkElement>("link[type='text/markdown']").href);
  if (!response.ok) throw new Error(String(response.status));
  return response.text();
});

const theme = one<HTMLSelectElement>("#theme");
theme.value = document.documentElement.dataset.theme ?? "system";
theme.hidden = false;
theme.addEventListener("change", () => {
  if (theme.value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme.value;
  try {
    localStorage.setItem("skyhand-docs-theme", theme.value); // read by public/docs/theme.js
  } catch {
    // it holds for this page only
  }
});

// The part being read, in "On this page".
const links = [...document.querySelectorAll<HTMLAnchorElement>(".here a")];
const headings = links.map((link) => document.getElementById(link.hash.slice(1))!);
const mark = () => {
  const passed = headings.filter((heading) => heading.getBoundingClientRect().top < 120).length;
  for (const [i, link] of links.entries()) link.toggleAttribute("data-now", i === passed - 1);
};
mark();
addEventListener("scroll", mark, { passive: true });

// The search: the index comes with the first visit to the box.
const box = one<HTMLElement>("search");
const input = one<HTMLInputElement>("search input");
const results = one<HTMLUListElement>("#results");
const said = one<HTMLElement>("search [role=status]");
let index: Promise<Entry[]> | undefined;
let chosen = 0;
box.hidden = false;

const load = () =>
  (index ??= fetch(`${docs}search.json`)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .catch(() => {
      index = undefined; // try again with the next letter
      return [];
    }));
const options = () => [...results.querySelectorAll<HTMLElement>("[role=option]")];
const choose = (i: number) => {
  const all = options();
  chosen = all.length ? (i + all.length) % all.length : 0;
  for (const [n, option] of all.entries()) option.setAttribute("aria-selected", String(n === chosen));
  if (all.length) input.setAttribute("aria-activedescendant", all[chosen]!.id);
  else input.removeAttribute("aria-activedescendant");
  all[chosen]?.scrollIntoView({ block: "nearest" });
};
const show = (open: boolean) => {
  results.hidden = !open;
  input.setAttribute("aria-expanded", String(open));
};
async function find() {
  const query = input.value;
  const found = search(await load(), query);
  if (query !== input.value) return; // typed on meanwhile
  results.replaceChildren(...found.map(({ url, page, part }, i) => {
    const option = document.createElement("li");
    option.id = `result-${i}`;
    option.role = "option";
    const link = document.createElement("a");
    link.href = docs + url;
    link.tabIndex = -1;
    link.textContent = part || page;
    if (part) link.append(Object.assign(document.createElement("span"), { textContent: page }));
    option.append(link);
    return option;
  }));
  const nothing = Boolean(query.trim()) && !found.length;
  said.textContent = nothing ? said.dataset.nothing! : "";
  if (nothing) results.append(Object.assign(document.createElement("li"), { textContent: said.dataset.nothing, className: "nothing" }));
  show(Boolean(query.trim()));
  choose(0);
}
input.addEventListener("focus", () => {
  void load();
  if (input.value.trim()) void find();
});
input.addEventListener("input", () => void find());
input.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown") choose(chosen + 1);
  else if (event.key === "ArrowUp") choose(chosen - 1);
  else if (event.key === "Enter") options()[chosen]?.querySelector("a")!.click();
  else if (event.key === "Escape") show(false);
  else return;
  event.preventDefault();
});
results.addEventListener("click", () => show(false)); // a result may be on this page
box.addEventListener("focusout", ({ relatedTarget }) => {
  if (!box.contains(relatedTarget as Node | null)) show(false);
});
addEventListener("keydown", (event) => {
  const { key, ctrlKey, metaKey, altKey, target } = event;
  if (key !== "/" || ctrlKey || metaKey || altKey || (target as Element).matches?.("input, select, textarea")) return;
  event.preventDefault();
  input.focus();
});
