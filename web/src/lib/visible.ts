export interface Part {
  text: string;
  /** A stand-in for a character that would be invisible or reorder the text. */
  hidden: boolean;
}

// Controls, format and bidi characters, line separators, surrogates, private use,
// unassigned, everything a font may leave out, and every space but the plain one.
const HIDDEN =
  /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Cn}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/gu;
const NAMES: Record<string, string> = { "\n": "↵", "\r": "CR", "\t": "Tab" };

/** Split text so that nothing in it can hide or change the order of the rest. */
export function visible(text: string): Part[] {
  const parts: Part[] = [];
  const plain = (part: string) => {
    if (part) parts.push({ text: part, hidden: false });
  };
  let end = 0;
  let lead = ""; // the break itself, after its marker
  for (const { 0: char, index } of text.matchAll(HIDDEN)) {
    plain(lead + text.slice(end, index));
    parts.push({ text: NAMES[char] ?? codePoint(char), hidden: true });
    lead = char === "\n" ? "\n" : "";
    end = index + char.length;
  }
  plain(lead + text.slice(end));
  return parts;
}

function codePoint(char: string): string {
  return `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;
}
