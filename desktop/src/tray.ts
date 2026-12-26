import { Menu, Tray } from "electron";
import type { Text } from "./text";

export interface TrayActions {
  open: () => void;
  stop: () => void;
  stopSharing: () => void;
  changeKey: () => void;
  quit: () => void;
}

/** The caller must keep the result, or the icon is garbage collected. */
export function createTray(icon: string, actions: TrayActions, text: Text): Tray {
  const tray = new Tray(icon);
  tray.setToolTip("Skyhand");
  setTrayMenu(tray, actions, text);
  tray.on("click", actions.open);
  return tray;
}

export function setTrayMenu(tray: Tray, actions: TrayActions, text: Text): void {
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: text.open, click: actions.open },
      { label: text.stopControl, click: actions.stop },
      { label: text.stopSharing, click: actions.stopSharing },
      { type: "separator" },
      { label: text.changeKey, click: actions.changeKey },
      { label: text.quit, click: actions.quit },
    ]),
  );
}
