/** What is said and seen in the made-up scenes of `demo.tsx`, in both languages. */

import type { Language } from "./lib/language";

const en = {
  folders: ["Inbox", "Sent", "Drafts", "Archive", "Trash"],
  mails: ["Invoice for December", "Meetings next week", "Photos of the Da Lat trip"],
  to: "To: Lan",
  body: "Hi Lan, here is the invoice for December.",
  send: "Send",
  cancel: "Cancel",
  hello: "Hi Skyhand, can you see my screen?",
  see: "Yes. You have a browser and a Terminal window open.",
  task: "Open the text editor and type a greeting for me.",
  onIt: "Sure, I am opening the text editor.",
  note: "Hello! Let's write some notes together today.",
  done: "Done. I typed the greeting into a new note.",
  search: "weather",
  before: "hello",
  echo: "done",
  file: "Save the file",
  /** A message with this in it is refused. */
  busy: "busy",
  titles: [
    "Open the text editor and type a greeting for me",
    "Find a recipe for beef pho",
    "",
    "Sort the files in the Travel photos folder by the day they were taken, please",
    "Change the text size of the Terminal window",
  ],
  saved: "I typed the greeting and saved the note.",
  /** In a made-up trace: what the model was told. */
  instruction:
    "You are Skyhand, an assistant that controls this computer.\nLook at the screen before each action, and say in one sentence what you will do.",
  controlNote: "The user has turned control on.",
  look: "Look at the new picture to see what the action did.",
  window: "Untitled document",
};

const vi: typeof en = {
  folders: ["Hộp thư đến", "Đã gửi", "Thư nháp", "Lưu trữ", "Thùng rác"],
  mails: ["Hoá đơn tháng 12", "Lịch họp tuần sau", "Ảnh chuyến đi Đà Lạt"],
  to: "Gửi: Lan",
  body: "Chào Lan, mình gửi bạn hoá đơn tháng 12.",
  send: "Gửi",
  cancel: "Huỷ",
  hello: "Chào Skyhand, bạn thấy màn hình của mình không?",
  see: "Mình thấy rồi. Bạn đang mở trình duyệt và một cửa sổ Terminal.",
  task: "Mở trình soạn thảo và gõ xin chào giúp mình.",
  onIt: "Được, mình mở trình soạn thảo.",
  note: "Xin chào! Hôm nay mình cùng viết ghi chú nhé.",
  done: "Xong rồi, mình đã gõ lời chào vào ghi chú mới.",
  search: "thời tiết",
  before: "xin chào",
  echo: "xong",
  file: "Lưu tệp",
  busy: "bận",
  titles: [
    "Mở trình soạn thảo và gõ xin chào giúp mình",
    "Tìm công thức nấu phở bò",
    "",
    "Sắp xếp lại các tệp trong thư mục Ảnh du lịch theo ngày chụp giúp mình nhé",
    "Đổi cỡ chữ của cửa sổ Terminal",
  ],
  saved: "Mình đã gõ lời chào và lưu ghi chú.",
  instruction:
    "Bạn là Skyhand, trợ lý điều khiển máy tính này.\nHãy nhìn màn hình trước mỗi thao tác, và nói trong một câu bạn sắp làm gì.",
  controlNote: "Người dùng đã bật điều khiển.",
  look: "Hãy xem hình mới để biết thao tác đã làm gì.",
  window: "Tài liệu chưa đặt tên",
};

export const DEMO_TEXTS: Record<Language, typeof en> = { en, vi };
