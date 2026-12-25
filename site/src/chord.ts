import type { Desktop } from "../../web/src/playground/desktop";

/** What went through the keyboard to get from one desktop to the next. Text is pasted, as the app does it. */
export function chord(before: Desktop, after: Desktop): string[] {
  if (after.app !== before.app) return [];
  if (after.old === "deleted" && before.old !== "deleted") return ["delete"];
  if (after.results && !before.results) return ["enter"];
  if (after.saved && !before.saved) return ["ctrl", "s"];
  const typed = (after.note && after.note !== before.note) || (after.query && after.query !== before.query);
  return typed ? ["ctrl", "v"] : [];
}
