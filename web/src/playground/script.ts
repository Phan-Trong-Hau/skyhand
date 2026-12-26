/** What the site's demo can do: a few small jobs, with the calls that the real model would make. */
import type { Level } from "../lib/level";
import { type Desktop, type Lang, PLACES, type Point } from "./desktop";

type Text = Record<Lang, string>;
type Args = Record<string, unknown>;

export interface Step {
  name: "click" | "scroll" | "type_text" | "press_keys";
  args: (lang: Lang) => Args;
  /** What it does to the pretend desktop. */
  change: (desktop: Desktop, lang: Lang) => Desktop;
}
export interface Job {
  /** On the button that suggests it. */
  label: Text;
  ask: Text;
  begin: Text;
  /** None if it only looks, for which control may be off. */
  steps: readonly Step[];
  done: Text | ((desktop: Desktop) => Text);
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

const openBrowser = click(PLACES.browser, (d) => ({ ...d, app: "browser", query: "", results: false, scroll: 0 }));
const openNotes = click(PLACES.notes, (d) => ({ ...d, app: "notes", note: null, saved: false, old: d.old === "selected" ? "there" : d.old }));

/** What the model says that it sees. */
function describe({ app, note, old, results }: Desktop): Text {
  if (app === "browser") {
    return results
      ? { vi: "Trình duyệt đang hiện ba công thức nấu phở bò.", en: "The browser shows three recipes for beef pho." }
      : { vi: "Trình duyệt đang mở, có ô tìm kiếm và một danh sách bài viết.", en: "The browser is open, with a search box and a list of articles." };
  }
  if (app === "none") {
    return { vi: "Chưa có ứng dụng nào mở, chỉ có hình nền và thanh ứng dụng bên phải.", en: "No app is open. There is only the wallpaper, and the dock on the right." };
  }
  if (old === "selected") return { vi: "Ứng dụng ghi chú đang mở “Danh sách cũ”.", en: "The notes app is showing “Old list”." };
  if (note === null) return { vi: "Ứng dụng ghi chú đang mở, với một ghi chú mới còn trống.", en: "The notes app is open, with a new note that is still empty." };
  const [first] = note.split("\n");
  return { vi: `Ứng dụng ghi chú đang mở. Ghi chú mới bắt đầu bằng “${first}”.`, en: `The notes app is open. The new note starts with “${first}”.` };
}

/** In the order in which they are suggested, and in which the demo plays them by itself. */
export const JOBS = {
  write: {
    label: { vi: "Gõ lời chào", en: "Type a greeting" },
    ask: {
      vi: "Mở trình soạn thảo và gõ lời chào giúp mình.",
      en: "Open the text editor and type a greeting for me.",
    },
    begin: { vi: "Được, mình mở ghi chú.", en: "Sure, opening your notes." },
    steps: [
      openNotes,
      click(PLACES.page, (d) => d),
      type({ vi: "Xin chào! Hôm nay trời đẹp quá.", en: "Hello! What a lovely day." }, (d, note) => ({ ...d, note })),
      press(["ctrl", "s"], (d) => ({ ...d, saved: true })),
    ],
    done: { vi: "Xong rồi, mình đã gõ lời chào và lưu lại.", en: "Done. I typed the greeting and saved it." },
    refused: { vi: "Được, mình không làm bước đó.", en: "Okay, I will leave that step." },
  },
  open: {
    label: { vi: "Mở trình duyệt", en: "Open the browser" },
    ask: { vi: "Mở trình duyệt giúp mình.", en: "Open the browser for me." },
    begin: { vi: "Được, mình mở ngay.", en: "Sure, opening it." },
    steps: [openBrowser],
    done: { vi: "Trình duyệt đã mở.", en: "The browser is open." },
    refused: { vi: "Được, mình không mở.", en: "Okay, I will not open it." },
  },
  scroll: {
    label: { vi: "Cuộn trang web", en: "Scroll the page" },
    ask: { vi: "Cuộn trang web xuống xem còn gì.", en: "Scroll the web page down to see what else is there." },
    begin: { vi: "Mình cuộn xuống nhé.", en: "Scrolling down." },
    steps: [
      openBrowser,
      { name: "scroll", args: () => ({ x: PLACES.list[0], y: PLACES.list[1], dy: 5 }), change: (d) => ({ ...d, scroll: 240 }) },
    ],
    done: { vi: "Đến cuối rồi. Bài cuối nói về đọc sách mỗi ngày.", en: "That is the end. The last article is about reading every day." },
    refused: { vi: "Được, mình không cuộn.", en: "Okay, I will not scroll." },
  },
  search: {
    label: { vi: "Tìm món phở", en: "Search for pho" },
    ask: { vi: "Tìm công thức nấu phở bò.", en: "Find a recipe for beef pho." },
    begin: { vi: "Để mình tìm trên web.", en: "Let me search the web." },
    steps: [
      openBrowser,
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
  remind: {
    label: { vi: "Viết lời nhắc", en: "Write a reminder" },
    ask: { vi: "Viết một lời nhắc: gọi nha sĩ lúc 3 giờ, rồi mua sữa.", en: "Write a reminder: call the dentist at 3, then buy milk." },
    begin: { vi: "Mình viết vào một ghi chú mới.", en: "I will put it in a new note." },
    steps: [
      openNotes,
      click(PLACES.page, (d) => d),
      type(
        { vi: "Nhắc việc hôm nay\n•  Gọi nha sĩ lúc 3 giờ\n•  Mua sữa", en: "To do today\n•  Call the dentist at 3\n•  Buy milk" },
        (d, note) => ({ ...d, note }),
      ),
    ],
    done: { vi: "Lời nhắc đã ở trong ghi chú mới.", en: "The reminder is in the new note." },
    refused: { vi: "Được, mình không viết.", en: "Okay, I will not write it." },
  },
  remove: {
    label: { vi: "Xoá ghi chú cũ", en: "Delete the old note" },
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
  look: {
    label: { vi: "Trên màn hình có gì?", en: "What is on my screen?" },
    ask: { vi: "Trên màn hình của mình có gì?", en: "What is on my screen?" },
    begin: { vi: "Để mình xem.", en: "Let me look." },
    steps: [],
    done: describe,
    refused: { vi: "Được.", en: "Okay." },
  },
} satisfies Record<string, Job>;

export type JobName = keyof typeof JOBS;
export const JOB_NAMES = Object.keys(JOBS) as JobName[];

/** The rules of _is_risky in src/skyhand/live.py, for the calls above. */
export function asksFirst(level: Level, name: Step["name"], args: Args): boolean {
  if (level === "full") return false;
  if (name === "click") return level === "ask";
  if (name === "scroll") return false;
  if (name === "type_text") return /\n/.test(String(args.text));
  return (args.keys as string[]).some((key) => ["enter", "delete", "s"].includes(key));
}

/** The job a typed message asks for, or "stop", or null if this demo does not know it. */
export function understand(message: string): JobName | "stop" | null {
  const text = message.toLowerCase().normalize("NFC");
  if (/^\s*(dừng|stop)(?!\p{L})/u.test(text)) return "stop";
  if (/xo[áa]|xóa|delete|remove/.test(text)) return "remove";
  if (/nhắc|remind/.test(text)) return "remind";
  if (/cuộn|scroll/.test(text)) return "scroll";
  if (/màn hình|screen|(what|do) you see/.test(text)) return "look";
  if (/tìm|phở|search|find|pho|recipe/.test(text)) return "search";
  if (/gõ|chào|ghi|soạn|viết|type|write|hello|greet|note|editor/.test(text)) return "write";
  if (/trình duyệt|trang web|browser/.test(text)) return "open";
  return null;
}
