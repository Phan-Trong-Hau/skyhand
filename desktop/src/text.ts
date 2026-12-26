/** Every word the app itself shows. The page has its own. */

export const LANGUAGES = ["en", "vi"] as const;
export type Language = (typeof LANGUAGES)[number];

const en = {
  open: "Open Skyhand",
  stopControl: "Stop control",
  stopSharing: "Stop sharing the screen",
  changeKey: "Change the API key…",
  quit: "Quit",
  retry: "Try again",
  windowCrashed: "The Skyhand window failed and has been closed.",
  pageFailed: "The Skyhand page could not be opened.",
  stopFailed: "The server did not answer the stop command, so it has been shut down.",
  nothingToStop: "There is no running Skyhand to stop.",
  noSandbox:
    "This system does not let the AppImage use Chromium's sandbox, so Skyhand does not run, to keep you safe. " +
    "Install the .deb instead.",
  portBusy: (port: number) =>
    `Port ${port} is in use, perhaps by another Skyhand. ` +
    "Stop it (the background service: systemctl --user stop skyhand) and try again.",
  uinputDenied:
    "Skyhand may not control the mouse and keyboard yet (/dev/uinput). " +
    "Install the udev rule as the README says, then restart the computer.",
  serverStopped: (how: string) => `The Skyhand server has stopped (${how}).`,
  exitCode: (code: number | null) => `code ${code}`,
  serverMissing: (command: string) => `The Skyhand server was not found (${command}).`,
  serverFailed: (code: string | undefined) => `The Skyhand server could not be run (${code}).`,
  serverSlow: "The Skyhand server took too long to start.",
  setup: "Skyhand needs one more step.",
  setupClipboard: "To type text, install wl-clipboard:",
  setupRestart: "Control of the mouse and keyboard is not in effect yet: restart the computer.",
  setupRule:
    "To control the mouse and keyboard, install the udev rule. After that every program in your " +
    "login session can simulate a mouse and keyboard:",
  notWayland: "This is not a Wayland desktop session, and Skyhand needs one.",
  noKey: "There is no API key yet. Open Skyhand and paste one in Settings.",
  running: "Skyhand is running",
};

export type Text = typeof en;

const vi: Text = {
  open: "Mở Skyhand",
  stopControl: "Dừng điều khiển",
  stopSharing: "Ngừng chia sẻ màn hình",
  changeKey: "Đổi khoá API…",
  quit: "Thoát",
  retry: "Thử lại",
  windowCrashed: "Cửa sổ Skyhand gặp lỗi và đã đóng.",
  pageFailed: "Không mở được trang Skyhand.",
  stopFailed: "Máy chủ không trả lời lệnh dừng nên đã bị tắt.",
  nothingToStop: "Không có Skyhand nào đang chạy để dừng.",
  noSandbox:
    "Hệ thống này không cho AppImage dùng sandbox của Chromium, nên Skyhand không chạy để giữ an toàn. " +
    "Hãy cài bản .deb.",
  portBusy: (port) =>
    `Cổng ${port} đang được dùng, có thể bởi một Skyhand khác. ` +
    "Hãy tắt nó (dịch vụ nền: systemctl --user stop skyhand) rồi thử lại.",
  uinputDenied:
    "Skyhand chưa được phép điều khiển chuột và bàn phím (/dev/uinput). " +
    "Hãy cài luật udev theo README rồi khởi động lại máy.",
  serverStopped: (how) => `Máy chủ Skyhand đã dừng (${how}).`,
  exitCode: (code) => `mã ${code}`,
  serverMissing: (command) => `Không tìm thấy máy chủ Skyhand (${command}).`,
  serverFailed: (code) => `Không chạy được máy chủ Skyhand (${code}).`,
  serverSlow: "Máy chủ Skyhand khởi động quá lâu.",
  setup: "Skyhand cần thêm một bước.",
  setupClipboard: "Để gõ chữ, hãy cài wl-clipboard:",
  setupRestart: "Quyền điều khiển chuột và bàn phím chưa có hiệu lực: hãy khởi động lại máy.",
  setupRule:
    "Để điều khiển chuột và bàn phím, hãy cài luật udev. Sau đó mọi chương trình trong phiên " +
    "đăng nhập của bạn đều giả lập được chuột và bàn phím:",
  notWayland: "Đây không phải phiên Wayland, mà Skyhand cần Wayland.",
  noKey: "Chưa có khoá API. Hãy mở Skyhand rồi dán khoá vào Cài đặt.",
  running: "Skyhand đang chạy",
};

export const TEXT: Record<Language, Text> = { en, vi };
