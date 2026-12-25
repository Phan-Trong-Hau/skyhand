/** Every word the app itself shows. The page has its own. */

export const LANGUAGES = ["en", "vi"] as const;
export type Language = (typeof LANGUAGES)[number];

const en = {
  open: "Open skyhand",
  stopControl: "Stop control",
  stopSharing: "Stop sharing the screen",
  changeKey: "Change the API key…",
  quit: "Quit",
  retry: "Try again",
  windowCrashed: "The skyhand window failed and has been closed.",
  pageFailed: "The skyhand page could not be opened.",
  stopFailed: "The server did not answer the stop command, so it has been shut down.",
  nothingToStop: "There is no running skyhand to stop.",
  noSandbox:
    "This system does not let the AppImage use Chromium's sandbox, so skyhand does not run, to keep you safe. " +
    "Install the .deb instead.",
  portBusy: (port: number) =>
    `Port ${port} is in use, perhaps by another skyhand. ` +
    "Stop it (the background service: systemctl --user stop skyhand) and try again.",
  uinputDenied:
    "skyhand may not control the mouse and keyboard yet (/dev/uinput). " +
    "Install the udev rule as the README says, then restart the computer.",
  serverStopped: (how: string) => `The skyhand server has stopped (${how}).`,
  exitCode: (code: number | null) => `code ${code}`,
  serverMissing: (command: string) => `The skyhand server was not found (${command}).`,
  serverFailed: (code: string | undefined) => `The skyhand server could not be run (${code}).`,
  serverSlow: "The skyhand server took too long to start.",
  setup: "skyhand needs one more step.",
  setupClipboard: "To type text, install wl-clipboard:",
  setupRestart: "Control of the mouse and keyboard is not in effect yet: restart the computer.",
  setupRule:
    "To control the mouse and keyboard, install the udev rule. After that every program in your " +
    "login session can simulate a mouse and keyboard:",
  notWayland: "This is not a Wayland desktop session, and skyhand needs one.",
  noKey: "There is no API key yet. Open skyhand and paste one in Settings.",
  running: "skyhand is running",
};

export type Text = typeof en;

const vi: Text = {
  open: "Mở skyhand",
  stopControl: "Dừng điều khiển",
  stopSharing: "Ngừng chia sẻ màn hình",
  changeKey: "Đổi khoá API…",
  quit: "Thoát",
  retry: "Thử lại",
  windowCrashed: "Cửa sổ skyhand gặp lỗi và đã đóng.",
  pageFailed: "Không mở được trang skyhand.",
  stopFailed: "Máy chủ không trả lời lệnh dừng nên đã bị tắt.",
  nothingToStop: "Không có skyhand nào đang chạy để dừng.",
  noSandbox:
    "Hệ thống này không cho AppImage dùng sandbox của Chromium, nên skyhand không chạy để giữ an toàn. " +
    "Hãy cài bản .deb.",
  portBusy: (port) =>
    `Cổng ${port} đang được dùng, có thể bởi một skyhand khác. ` +
    "Hãy tắt nó (dịch vụ nền: systemctl --user stop skyhand) rồi thử lại.",
  uinputDenied:
    "skyhand chưa được phép điều khiển chuột và bàn phím (/dev/uinput). " +
    "Hãy cài luật udev theo README rồi khởi động lại máy.",
  serverStopped: (how) => `Máy chủ skyhand đã dừng (${how}).`,
  exitCode: (code) => `mã ${code}`,
  serverMissing: (command) => `Không tìm thấy máy chủ skyhand (${command}).`,
  serverFailed: (code) => `Không chạy được máy chủ skyhand (${code}).`,
  serverSlow: "Máy chủ skyhand khởi động quá lâu.",
  setup: "skyhand cần thêm một bước.",
  setupClipboard: "Để gõ chữ, hãy cài wl-clipboard:",
  setupRestart: "Quyền điều khiển chuột và bàn phím chưa có hiệu lực: hãy khởi động lại máy.",
  setupRule:
    "Để điều khiển chuột và bàn phím, hãy cài luật udev. Sau đó mọi chương trình trong phiên " +
    "đăng nhập của bạn đều giả lập được chuột và bàn phím:",
  notWayland: "Đây không phải phiên Wayland, mà skyhand cần Wayland.",
  noKey: "Chưa có khoá API. Hãy mở skyhand rồi dán khoá vào Cài đặt.",
  running: "skyhand đang chạy",
};

export const TEXT: Record<Language, Text> = { en, vi };
