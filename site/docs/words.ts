/** The words around the pages. The pages themselves are in en/ and vi/. */
import type { Lang } from "../src/copy.ts";

/** In the order of the sidebar. A page names its group in its head. */
export const GROUPS = ["begin", "use", "help", "reference"] as const;
export type Group = (typeof GROUPS)[number];

interface Words {
  site: string; // follows a page's title in the browser's tab
  docs: string;
  skip: string;
  menu: string;
  here: string;
  topics: string;
  previous: string;
  next: string;
  turn: string; // the name of the links to the previous and next page
  warning: string;
  unreleased: string;
  language: string;
  theme: string;
  themes: Record<"system" | "light" | "dark", string>;
  search: string;
  nothing: string;
  commands: string;
  copy: string;
  copied: string;
  copyPage: string;
  markdown: string;
  groups: Record<Group, string>;
}

export const WORDS: Record<Lang, Words> = {
  en: {
    site: "Skyhand docs",
    docs: "Docs",
    skip: "Skip to content",
    menu: "Menu",
    here: "On this page",
    topics: "All pages",
    previous: "Previous",
    next: "Next",
    turn: "Previous and next page",
    warning: "Warning",
    unreleased: "unreleased",
    language: "Language",
    theme: "Theme",
    themes: { system: "System", light: "Light", dark: "Dark" },
    search: "Search",
    nothing: "No results",
    commands: "code",
    copy: "Copy",
    copied: "Copied",
    copyPage: "Copy page",
    markdown: "View as Markdown",
    groups: { begin: "Get started", use: "Use Skyhand", help: "Help", reference: "Developer reference" },
  },
  vi: {
    site: "tài liệu Skyhand",
    docs: "Tài liệu",
    skip: "Tới nội dung",
    menu: "Mục lục",
    here: "Trong trang này",
    topics: "Mọi trang",
    previous: "Trước",
    next: "Tiếp",
    turn: "Trang trước và trang tiếp",
    warning: "Lưu ý",
    unreleased: "chưa phát hành",
    language: "Ngôn ngữ",
    theme: "Giao diện",
    themes: { system: "Hệ thống", light: "Sáng", dark: "Tối" },
    search: "Tìm",
    nothing: "Không có kết quả",
    commands: "mã",
    copy: "Chép",
    copied: "Đã chép",
    copyPage: "Chép trang",
    markdown: "Xem bản Markdown",
    groups: { begin: "Bắt đầu", use: "Sử dụng", help: "Trợ giúp", reference: "Cho nhà phát triển" },
  },
};
