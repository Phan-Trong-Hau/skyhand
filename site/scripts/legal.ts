/** The notices that the licences of others ask for: in the scripts, and as one text next to the pages. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");

/** The parts of GSAP that the site uses, each with a notice that its licence forbids to remove. */
const GSAP = ["gsap-core", "CSSPlugin", "Observer", "ScrollTrigger"];

/** The bundler changes only the indentation. */
const flat = (text: string) => text.replace(/^[ \t]+/gm, "");

export const lostNotices = (js: string): string[] => {
  const built = flat(js);
  return GSAP.filter((name) => {
    const notice = /\/\*![^]*?\*\//.exec(readFileSync(join(ROOT, `site/node_modules/gsap/${name}.js`), "utf8"));
    return !notice || !built.includes(flat(notice[0]));
  });
};

/** Needs only Python's standard library, and node_modules in site/ and web/. A licence that is not allowed stops the build. */
export const licenses = (): string =>
  execFileSync("python3", ["-X", "utf8", join(ROOT, "packaging/notices.py"), "site"], { encoding: "utf8" });
