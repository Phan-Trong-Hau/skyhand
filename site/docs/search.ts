/** Finds pages in the index that outputs.ts makes. Runs in the browser. */
export interface Entry {
  url: string; // from the first page
  page: string;
  part: string; // the heading; empty for a page's beginning
  text: string;
}

/** Without case and accents, so that "xoa" finds "Xoá". */
export const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();

/** The entries that have every word, the best first: a word in a title counts more than one in the text. */
export function search(entries: Entry[], query: string, most = 8): Entry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const score = ({ page, part, text }: Entry) => {
    const [inPage, inPart, inText] = [fold(page), fold(part), fold(text)];
    let total = 0;
    for (const word of words) {
      const points = (inPart.includes(word) ? 10 : 0) + (inPage.includes(word) ? (part ? 2 : 8) : 0) + (inText.includes(word) ? 1 : 0);
      if (!points) return 0;
      total += points;
    }
    return total;
  };
  return entries
    .map((entry) => ({ entry, points: score(entry) }))
    .filter(({ points }) => points)
    .sort((a, b) => b.points - a.points)
    .slice(0, most)
    .map(({ entry }) => entry);
}
