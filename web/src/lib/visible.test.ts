import { expect, test } from "vitest";
import { visible } from "./visible";

const shown = (text: string) =>
  visible(text)
    .map((part) => (part.hidden ? `[${part.text}]` : part.text))
    .join("");

test("ordinary Vietnamese, composed or not, is left alone", () => {
  expect(shown("Xin chào, bạn khoẻ không?")).toBe("Xin chào, bạn khoẻ không?");
  const decomposed = "ế".normalize("NFD");
  expect(shown(decomposed)).toBe(decomposed);
});

test("line breaks and tabs are marked and still break the line", () => {
  expect(shown("ls\nrm\r\tx")).toBe("ls[↵]\nrm[CR][Tab]x");
});

test.each([
  ["\u0000", "U+0000"],
  ["\u001b", "U+001B"],
  ["\u0085", "U+0085"],
  ["\u202e", "U+202E"],
  ["\u2066", "U+2066"],
  ["\u200b", "U+200B"],
  ["\u200f", "U+200F"],
  ["\u2028", "U+2028"],
  ["\u00a0", "U+00A0"],
  ["\u3000", "U+3000"],
  ["\u3164", "U+3164"],
  ["\u2800", "U+2800"],
  ["\ufeff", "U+FEFF"],
  ["\u{e0041}", "U+E0041"],
  ["\ud800", "U+D800"],
])("%j is shown by its code point", (char, name) => {
  expect(shown(`a${char}b`)).toBe(`a[${name}]b`);
});
