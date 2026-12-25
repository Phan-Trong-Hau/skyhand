import { Menu, Tray } from "electron";

export interface TrayActions {
  open: () => void;
  stop: () => void;
  stopSharing: () => void;
  changeKey: () => void;
  quit: () => void;
}

/** The caller must keep the result, or the icon is garbage collected. */
export function createTray(icon: string, actions: TrayActions): Tray {
  const tray = new Tray(icon);
  tray.setToolTip("skyhand");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Mở skyhand", click: actions.open },
      { label: "Dừng điều khiển", click: actions.stop },
      { label: "Ngừng chia sẻ màn hình", click: actions.stopSharing },
      { type: "separator" },
      { label: "Đổi khoá API…", click: actions.changeKey },
      { label: "Thoát", click: actions.quit },
    ]),
  );
  tray.on("click", actions.open);
  return tray;
}
