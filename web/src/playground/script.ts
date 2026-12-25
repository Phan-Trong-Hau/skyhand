/** What the site's demo can do: three small jobs, with the calls that the real model would make. */
import type { Level } from "../lib/level";
import { type Desktop, type Lang, PLACES, type Point } from "./desktop";

type Text = Record<Lang, string>;
type Args = Record<string, unknown>;

export interface Step {
  name: "click" | "type_text" | "press_keys";
  args: (lang: Lang) => Args;
  /** What it does to the pretend desktop. */
  change: (desktop: Desktop, lang: Lang) => Desktop;
}
export interface Job {
  ask: Text;
  begin: Text;
  steps: readonly Step[];
  done: Text;
  /** When the user has refused a step. */
  refused: Text;
}

const click = ([x, y]: Point, change: Step["change"]): Step => ({ name: "click", args: () => ({ x, y }), change });
const type = (text: Text, change: (desktop: Desktop, text: string) => Desktop): Step => ({
  name: "type_text",
  args: (lang) => ({ text: text[lang] }),
  change: (desktop, lang) => change(desktop, text[lang]),
});
const press = (keys: string[], change: Step["change"]): Step => ({ name: "press_keys", args: () => ({ keys }), change });

export const JOBS = {
  write: {
    ask: {
      vi: "Mở trình soạn thảo và gõ lời chào giúp mình.",
      en: "Open the text editor and type a greeting for me.",
    },
    begin: { vi: "Được, mình mở ghi chú.", en: "Sure, opening your notes." },
    steps: [
      click(PLACES.notes, (d) => ({ ...d, app: "notes", note: null, saved: false, old: d.old === "selected" ? "there" : d.old })),
      click(PLACES.page, (d) => d),
      type({ vi: "Xin chào! Hôm nay trời đẹp quá.", en: "Hello! What a lovely day." }, (d, note) => ({ ...d, note })),
      press(["ctrl", "s"], (d) => ({ ...d, saved: true })),
    ],
    done: { vi: "Xong rồi, mình đã gõ lời chào và lưu lại.", en: "Done. I typed the greeting and saved it." },
    refused: { vi: "Được, mình không làm bước đó.", en: "Okay, I will leave that step." },
  },
  search: {
    ask: { vi: "Tìm công thức nấu phở bò.", en: "Find a recipe for beef pho." },
    begin: { vi: "Để mình tìm trên web.", en: "Let me search the web." },
    steps: [
      click(PLACES.browser, (d) => ({ ...d, app: "browser", query: "", results: false })),
      click(PLACES.search, (d) => d),
      type({ vi: "công thức phở bò", en: "beef pho recipe" }, (d, query) => ({ ...d, query })),
      press(["enter"], (d) => ({ ...d, results: true })),
    ],
    done: {
      vi: "Mình thấy ba công thức. Cách đầu tiên ninh xương sáu tiếng.",
      en: "I found three recipes. The first simmers the bones for six hours.",
    },
    refused: { vi: "Được, mình không tìm nữa.", en: "Okay, I will not search." },
  },
  remove: {
    ask: { vi: "Xoá ghi chú “Danh sách cũ”.", en: "Delete the note called “Old list”." },
    begin: { vi: "Mình mở ghi chú để tìm nó.", en: "Opening your notes to find it." },
    steps: [
      click(PLACES.notes, (d) => ({ ...d, app: "notes", old: "there" })),
      click(PLACES.oldNote, (d) => ({ ...d, old: "selected" })),
      press(["delete"], (d) => ({ ...d, old: "deleted" })),
    ],
    done: { vi: "Mình đã xoá ghi chú đó.", en: "I deleted that note." },
    refused: { vi: "Được, mình giữ nguyên ghi chú.", en: "Okay, the note stays." },
  },
} satisfies Record<string, Job>;

export type JobName = keyof typeof JOBS;
export const isJob = (name: unknown): name is JobName => typeof name === "string" && Object.hasOwn(JOBS, name);

/** The rules of _is_risky in src/skyhand/live.py, for the calls above. */
export function asksFirst(level: Level, name: Step["name"], args: Args): boolean {
  if (level === "full") return false;
  if (name === "click") return level === "ask";
  if (name === "type_text") return /\n/.test(String(args.text));
  return (args.keys as string[]).some((key) => ["enter", "delete", "s"].includes(key));
}

/** The job a typed message asks for, or "stop", or null if this demo does not know it. */
export function understand(message: string): JobName | "stop" | null {
  const text = message.toLowerCase().normalize("NFC");
  if (/^\s*(dừng|stop)(?!\p{L})/u.test(text)) return "stop";
  if (/xo[áa]|xóa|delete|remove/.test(text)) return "remove";
  if (/tìm|phở|search|find|pho|recipe/.test(text)) return "search";
  if (/gõ|chào|ghi|soạn|viết|type|write|hello|greet|note|editor/.test(text)) return "write";
  return null;
}
