import { expect, test } from "vitest";
import { DEMO_TEXTS } from "../../demo-text";
import { en } from "./en";
import { vi } from "./vi";

const VIETNAMESE = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]/i;

/** Every word by its path; functions are called with made-up arguments. */
function words(value: unknown, path = ""): [string, string][] {
  if (typeof value === "function") {
    return words(path === "target.label" ? value("click", 1, 2) : value(2, 3, 4), path);
  }
  if (typeof value === "string") return [[path, value]];
  return Object.entries(value as object).flatMap(([key, inner]) =>
    words(inner, path ? `${path}.${key}` : key),
  );
}
const paths = (value: unknown) => words(value).map(([path]) => path);

test.each([
  ["interface", en, vi],
  ["demo", DEMO_TEXTS.en, DEMO_TEXTS.vi],
])("the %s has every word in both languages", (_what, english, vietnamese) => {
  expect(paths(vietnamese)).toEqual(paths(english));
  const other = new Map(words(vietnamese));
  for (const [path, word] of words(english)) {
    expect(word, path).not.toMatch(VIETNAMESE);
    if (path === "titles.2") continue; // a session in which the user said nothing
    expect(word.trim(), path).not.toBe("");
    expect(other.get(path)!.trim(), path).not.toBe("");
    expect(other.get(path), path).not.toBe(word);
  }
});

test("no other file has Vietnamese in it", () => {
  // The playground is the site's demo, bilingual by itself.
  const files = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/*.test.*", "!/src/playground/**"], {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const own = ["/src/lib/text/vi.ts", "/src/demo-text.ts"];
  expect(Object.keys(files)).toEqual(expect.arrayContaining(own));
  for (const [name, source] of Object.entries(files)) {
    if (own.includes(name)) continue;
    expect(source.replace('name: "Tiếng Việt"', ""), name).not.toMatch(VIETNAMESE);
  }
});

test("the approval words are those the server listens for", () => {
  expect([en.confirm.phrase("7"), vi.confirm.phrase("7")]).toEqual(["allow 7", "cho phép 7"]);
  expect(en.confirm.quiet).toContain("“no”");
  expect(vi.confirm.quiet).toContain("“không”");
});

test("numbers and plurals", () => {
  expect(en.confirm.characters(1)).toBe("1 character");
  expect(en.confirm.characters(1234)).toBe("1,234 characters");
  expect(vi.confirm.characters(1234)).toBe("1.234 ký tự");
});
